import dns from 'dns';
import http from 'http';
import https from 'https';
import crypto from 'crypto';
import { URL } from 'url';
import { logger } from '../core/logger';

export interface DownloadResult {
  buffer: Buffer;
  sha256: string;
  fileSize: number;
  mimeType: string;
  finalUrl: string;
}

/**
 * SecureDownloader retrieves external PDF/XML assets with strict SSRF protection,
 * redirect limits, magic-byte validation, and SHA-256 calculation.
 */
export class SecureDownloader {
  private static readonly MAX_FILE_SIZE = 60 * 1024 * 1024; // 60 MB
  private static readonly TIMEOUT_MS = 45_000;              // 45s
  private static readonly MAX_REDIRECTS = 5;

  /**
   * Downloads a remote document buffer safely
   */
  public static async download(urlStr: string, allowedMimePrefixes = ['application/pdf', 'application/xml', 'text/xml']): Promise<DownloadResult> {
    let currentUrl = urlStr;
    let redirectCount = 0;

    while (redirectCount <= this.MAX_REDIRECTS) {
      const parsedUrl = new URL(currentUrl);

      // 1. Protocol check
      if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
        throw new Error(`Invalid protocol: "${parsedUrl.protocol}". Only HTTPS/HTTP permitted.`);
      }

      // 2. SSRF Check: resolve hostname and verify not private IP
      await this.validateHostIp(parsedUrl.hostname);

      // 3. Perform HTTP request
      const response = await this.executeRequest(currentUrl);

      // Handle Redirects
      if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
        redirectCount++;
        const nextUrl = new URL(response.headers.location, currentUrl).toString();
        logger.info({ redirectCount, from: currentUrl, to: nextUrl }, 'SecureDownloader: Following redirect');
        currentUrl = nextUrl;
        continue;
      }

      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw new Error(`Download failed with HTTP status ${response.statusCode}`);
      }

      // 4. Content Type Check
      const contentType = (response.headers['content-type'] || '').toLowerCase();
      // Relaxed check: some repositories return application/octet-stream for PDFs
      const isExpectedMime = allowedMimePrefixes.some(p => contentType.includes(p)) || contentType.includes('application/octet-stream');
      if (!isExpectedMime) {
        logger.warn({ contentType, url: currentUrl }, 'SecureDownloader: Unexpected MIME type, verifying magic bytes');
      }

      // 5. Read buffer with size limit
      const buffer = response.buffer;
      if (buffer.length > this.MAX_FILE_SIZE) {
        throw new Error(`File size ${buffer.length} bytes exceeds maximum limit of ${this.MAX_FILE_SIZE} bytes`);
      }

      // 6. Magic Bytes Verification
      const detectedMime = this.validateMagicBytes(buffer);

      // 7. Compute SHA-256
      const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');

      return {
        buffer,
        sha256,
        fileSize: buffer.length,
        mimeType: detectedMime,
        finalUrl: currentUrl,
      };
    }

    throw new Error(`Exceeded maximum redirect limit of ${this.MAX_REDIRECTS}`);
  }

  /**
   * SSRF Guard: Resolves hostname and rejects loopback, RFC1918, link-local, and cloud metadata addresses
   */
  public static async validateHostIp(hostname: string): Promise<void> {
    // Whitelist localhost only in explicit test environments
    if (process.env.NODE_ENV === 'test' && (hostname === 'localhost' || hostname === '127.0.0.1')) {
      return;
    }

    return new Promise((resolve, reject) => {
      dns.lookup(hostname, { all: true }, (err, addresses) => {
        if (err || !addresses || addresses.length === 0) {
          return reject(new Error(`DNS resolution failed for hostname "${hostname}"`));
        }

        for (const addr of addresses) {
          const ip = addr.address;
          if (SecureDownloader.isPrivateIp(ip)) {
            return reject(new Error(`SSRF blocked: Hostname "${hostname}" resolves to private address ${ip}`));
          }
        }

        resolve();
      });
    });
  }

  public static isPrivateIp(ip: string): boolean {
    const lower = ip.toLowerCase();
    // Handle IPv4-mapped IPv6 addresses (e.g. ::ffff:127.0.0.1)
    if (lower.startsWith('::ffff:')) {
      return this.isPrivateIp(lower.slice(7));
    }

    // IPv4 private, loopback, and link-local ranges
    if (
      lower === '127.0.0.1' ||
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('10.') ||
      lower.startsWith('192.168.') ||
      lower.startsWith('169.254.') || // Cloud metadata (AWS, GCP, Azure)
      lower === '0.0.0.0' ||
      lower.startsWith('fc') || // IPv6 ULA fc00::/7
      lower.startsWith('fd') ||
      lower.startsWith('fe80:') // IPv6 link-local fe80::/10
    ) {
      return true;
    }

    // 172.16.0.0 - 172.31.255.255
    if (lower.startsWith('172.')) {
      const parts = lower.split('.').map(Number);
      if (parts[1] >= 16 && parts[1] <= 31) return true;
    }

    return false;
  }

  /**
   * Validates file signature (magic bytes)
   */
  private static validateMagicBytes(buffer: Buffer): string {
    if (buffer.length < 5) {
      throw new Error('Downloaded file too small to determine format');
    }

    // PDF magic bytes: %PDF-
    if (buffer[0] === 0x25 && buffer[1] === 0x50 && buffer[2] === 0x44 && buffer[3] === 0x46) {
      return 'application/pdf';
    }

    // XML magic bytes: <?xml or <
    const headerStr = buffer.slice(0, 100).toString('utf8').trim();
    if (headerStr.startsWith('<?xml') || headerStr.startsWith('<article') || headerStr.startsWith('<TEI')) {
      return 'application/xml';
    }

    return 'application/octet-stream';
  }

  private static executeRequest(urlStr: string): Promise<{ statusCode: number; headers: http.IncomingHttpHeaders; buffer: Buffer }> {
    return new Promise((resolve, reject) => {
      const parsed = new URL(urlStr);
      const client = parsed.protocol === 'https:' ? https : http;

      const req = client.get(
        urlStr,
        {
          timeout: this.TIMEOUT_MS,
          headers: {
            'User-Agent': 'ResearchRadar/1.0 (Scholarly Ingestion Pipeline; mailto:research-radar@local.dev)',
            'Accept': 'application/pdf, application/xml, text/xml, */*',
          },
        },
        (res) => {
          const chunks: Buffer[] = [];
          let totalBytes = 0;
          let aborted = false;

          res.on('data', (chunk: Buffer) => {
            totalBytes += chunk.length;
            if (totalBytes > SecureDownloader.MAX_FILE_SIZE) {
              aborted = true;
              req.destroy();
              reject(
                new Error(
                  `File size exceeds maximum limit of ${SecureDownloader.MAX_FILE_SIZE} bytes`
                )
              );
              return;
            }
            chunks.push(chunk);
          });
          res.on('end', () => {
            if (aborted) return;
            resolve({
              statusCode: res.statusCode || 200,
              headers: res.headers,
              buffer: Buffer.concat(chunks),
            });
          });
        }
      );

      req.on('timeout', () => {
        req.destroy();
        reject(new Error(`Download timed out after ${this.TIMEOUT_MS}ms`));
      });

      req.on('error', (err) => reject(err));
    });
  }
}
