from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any


class BoundingBox(BaseModel):
    x0: float
    y0: float
    x1: float
    y1: float


class NormalizedBox(BaseModel):
    top: float
    left: float
    width: float
    height: float


class ExtractedProvenance(BaseModel):
    pageNumber: Optional[int] = None
    bbox: Optional[BoundingBox] = None
    normalizedBox: Optional[NormalizedBox] = None
    xmlId: Optional[str] = None
    sourceLocator: Optional[str] = None


class ExtractedElement(BaseModel):
    id: str
    sourceId: Optional[str] = None
    type: str
    text: Optional[str] = None
    label: Optional[str] = None
    caption: Optional[str] = None
    level: Optional[int] = None
    orderIndex: int = 0
    parentId: Optional[str] = None
    sectionPath: List[str] = Field(default_factory=list)
    citationIds: Optional[List[str]] = None
    provenance: ExtractedProvenance = Field(default_factory=ExtractedProvenance)


class ExtractedSection(BaseModel):
    id: Optional[str] = None
    title: str
    level: int
    content: str
    orderIndex: int = 0
    parentId: Optional[str] = None
    sectionPath: List[str] = Field(default_factory=list)
    pageNumber: Optional[int] = None


class ExtractedTable(BaseModel):
    id: str
    label: Optional[str] = None
    caption: Optional[str] = None
    pageNumber: Optional[int] = None
    headers: List[str] = Field(default_factory=list)
    rows: List[List[str]] = Field(default_factory=list)
    rawCoordinates: Optional[BoundingBox] = None
    normalizedBox: Optional[NormalizedBox] = None
    footnotes: Optional[str] = None
    sectionPath: List[str] = Field(default_factory=list)
    sourceLocator: Optional[str] = None


class ExtractedFigure(BaseModel):
    id: str
    label: Optional[str] = None
    caption: Optional[str] = None
    pageNumber: Optional[int] = None
    storageKey: Optional[str] = None
    rawCoordinates: Optional[BoundingBox] = None
    normalizedBox: Optional[NormalizedBox] = None
    sectionPath: List[str] = Field(default_factory=list)
    sourceLocator: Optional[str] = None


class ExtractionQualityManifest(BaseModel):
    parserName: str = "docling"
    parserVersion: str = "1.0.0"
    expectedPageCount: Optional[int] = None
    processedPageCount: Optional[int] = None
    failedPages: List[int] = Field(default_factory=list)
    readingOrderStatus: str = "SUCCESS"
    sectionCoverageRatio: float = 1.0
    tableCount: int = 0
    tableExtractionStatus: str = "EXACT"
    figureCount: int = 0
    figureCaptionCoverage: float = 1.0
    referenceCount: int = 0
    referenceExtractionStatus: str = "UNPARSED"
    warnings: List[str] = Field(default_factory=list)


class CanonicalSourceInfo(BaseModel):
    assetId: Optional[str] = None
    sha256: Optional[str] = None
    format: str = "pdf"
    parserName: str = "docling"
    parserVersion: str = "1.0.0"


class CanonicalDocumentMetadata(BaseModel):
    title: Optional[str] = None
    authors: Optional[List[str]] = None
    abstract: Optional[str] = None
    doi: Optional[str] = None


class CanonicalExtractionOutput(BaseModel):
    schemaVersion: str = "1.0.0"
    paperVersionId: str
    source: Optional[CanonicalSourceInfo] = None
    metadata: Optional[CanonicalDocumentMetadata] = None
    elements: List[ExtractedElement] = Field(default_factory=list)
    sections: List[ExtractedSection] = Field(default_factory=list)
    tables: List[ExtractedTable] = Field(default_factory=list)
    figures: List[ExtractedFigure] = Field(default_factory=list)
    references: List[Dict[str, Any]] = Field(default_factory=list)
    manifest: ExtractionQualityManifest
