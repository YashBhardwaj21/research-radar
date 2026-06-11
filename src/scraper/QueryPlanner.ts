import axios from 'axios';
import { logger } from '../core/logger';

export interface QueryPlan {
  originalQuery: string;
  optimizedQueries: string[];
}

export class QueryPlanner {
  private aiServiceUrl: string;

  constructor() {
    this.aiServiceUrl = process.env.AI_SERVICE_URL || 'http://localhost:8000';
  }

  /**
   * Generates optimized search queries by calling the internal AI Service (FastAPI + Groq).
   * Falls back to returning the original query if the AI service fails.
   */
  async generatePlan(query: string): Promise<QueryPlan> {
    try {
      logger.info({ query }, 'Requesting query plan from AI Service');
      
      const response = await axios.post(`${this.aiServiceUrl}/plan-query`, {
        query: query
      }, {
        timeout: 10000 // 10 seconds timeout
      });

      if (response.data && Array.isArray(response.data.queries)) {
        logger.info({ original: query, planned: response.data.queries }, 'Successfully generated query plan');
        return {
          originalQuery: query,
          optimizedQueries: response.data.queries
        };
      }

      throw new Error('Invalid response format from AI Service');
    } catch (error: any) {
      logger.error({ err: error.message, query }, 'Failed to generate query plan from AI service, falling back to original query');
      
      // Fallback
      return {
        originalQuery: query,
        optimizedQueries: [query]
      };
    }
  }
}
