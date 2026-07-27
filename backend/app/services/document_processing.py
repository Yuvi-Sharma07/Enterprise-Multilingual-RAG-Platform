import io
import os
import re
import hashlib
import logging
import docx
import fitz  # PyMuPDF
from PIL import Image
from typing import List, Dict, Any, Tuple
import langdetect
from app.core.config import settings
from app.core.exceptions import ProcessingException

# Ensure Tesseract path is set for local Windows execution
if os.name == 'nt' and hasattr(settings, 'TESSERACT_CMD') and settings.TESSERACT_CMD != 'tesseract':
    import pytesseract
    pytesseract.pytesseract.tesseract_cmd = settings.TESSERACT_CMD
else:
    import pytesseract

logger = logging.getLogger("app.processing")

class DocumentProcessingService:
    @staticmethod
    def calculate_hash(file_content: bytes) -> str:
        """Computes SHA-256 checksum of file contents for duplicate detection."""
        return hashlib.sha256(file_content).hexdigest()

    @staticmethod
    def detect_language(text: str) -> str:
        """Determines the primary language of the text, falling back to 'en'."""
        if not text or len(text.strip()) < 10:
            return "en"
        try:
            return langdetect.detect(text)
        except Exception:
            return "en"

    def extract_text(self, file_path: str, file_type: str) -> List[Dict[str, Any]]:
        """Parses documents based on extension, running Tesseract OCR if PDF pages are scanned."""
        if not os.path.exists(file_path):
            raise ProcessingException(f"File not found at path: {file_path}")

        logger.info(f"Extracting text from {file_path} (Type: {file_type})")
        
        if file_type == "txt":
            return self._parse_txt(file_path)
        elif file_type == "docx":
            return self._parse_docx(file_path)
        elif file_type == "pdf":
            return self._parse_pdf_with_ocr_fallback(file_path)
        else:
            raise ProcessingException(f"Unsupported file type: {file_type}")

    def _parse_txt(self, file_path: str) -> List[Dict[str, Any]]:
        try:
            with open(file_path, "r", encoding="utf-8", errors="ignore") as f:
                text = f.read()
            return [{"page": 1, "text": text.strip(), "is_ocr": False}]
        except Exception as e:
            raise ProcessingException(f"Failed to read TXT file: {str(e)}")

    def _parse_docx(self, file_path: str) -> List[Dict[str, Any]]:
        try:
            doc = docx.Document(file_path)
            paragraphs = [p.text.strip() for p in doc.paragraphs if p.text.strip()]
            full_text = "\n\n".join(paragraphs)
            return [{"page": 1, "text": full_text, "is_ocr": False}]
        except Exception as e:
            raise ProcessingException(f"Failed to parse DOCX file: {str(e)}")

    def _parse_pdf_with_ocr_fallback(self, file_path: str) -> List[Dict[str, Any]]:
        pages_data = []
        try:
            doc = fitz.open(file_path)
            for page_idx in range(len(doc)):
                page = doc[page_idx]
                text = page.get_text()
                
                is_ocr = False
                # Trigger OCR if page text length is extremely low, suggesting a scanned document
                if len(text.strip()) < 50:
                    logger.info(f"Page {page_idx + 1} appears scanned. Invoking Tesseract OCR fallback...")
                    try:
                        # Render page to high-quality image (150 DPI)
                        pix = page.get_pixmap(dpi=150)
                        img_data = pix.tobytes("png")
                        img = Image.open(io.BytesIO(img_data))
                        
                        # Run OCR
                        text = pytesseract.image_to_string(img)
                        is_ocr = True
                    except Exception as ocr_err:
                        logger.error(f"OCR failed for page {page_idx + 1}: {str(ocr_err)}")
                        # Keep original text (which is likely empty or garbled)
                
                pages_data.append({
                    "page": page_idx + 1,
                    "text": text.strip(),
                    "is_ocr": is_ocr
                })
            doc.close()
            return pages_data
        except Exception as e:
            raise ProcessingException(f"Failed to parse PDF file: {str(e)}")

    def chunk_text(
        self, 
        pages_data: List[Dict[str, Any]], 
        chunk_size: int = settings.DEFAULT_CHUNK_SIZE, 
        overlap: int = settings.DEFAULT_CHUNK_OVERLAP
    ) -> List[Dict[str, Any]]:
        """Splits document pages into overlapping, sentence-boundary-preserving chunks."""
        chunks = []
        chunk_index = 0

        # Adjust chunk size based on document properties (Auto-chunk optimization)
        # If document is short, we decrease chunk size to preserve high specificity;
        # if long, we maintain standard chunk sizes.
        total_chars = sum(len(page["text"]) for page in pages_data)
        if total_chars < 5000:
            chunk_size = min(250, chunk_size)
            overlap = min(25, overlap)
            logger.info(f"Auto-optimized chunk size to {chunk_size} due to small document size.")

        for page in pages_data:
            page_text = page["text"]
            page_num = page["page"]
            is_ocr = page["is_ocr"]

            if not page_text:
                continue

            # Split into sentence candidates using basic regex
            sentences = re.split(r'(?<=[.!?।])\s+', page_text) # Handles hindi sentence markers as well
            
            current_chunk: List[str] = []
            current_len = 0

            for sentence in sentences:
                sentence = sentence.strip()
                if not sentence:
                    continue
                
                # If a single sentence exceeds the chunk size, we force split it
                if len(sentence) > chunk_size:
                    if current_chunk:
                        chunks.append(self._create_chunk_dict(current_chunk, page_num, chunk_index, is_ocr))
                        chunk_index += 1
                        current_chunk = []
                        current_len = 0
                    
                    # Split long sentence character-wise
                    for i in range(0, len(sentence), chunk_size - overlap):
                        part = sentence[i:i + chunk_size]
                        chunks.append(self._create_chunk_dict([part], page_num, chunk_index, is_ocr))
                        chunk_index += 1
                    continue

                if current_len + len(sentence) > chunk_size:
                    chunks.append(self._create_chunk_dict(current_chunk, page_num, chunk_index, is_ocr))
                    chunk_index += 1
                    
                    # Maintain overlapping elements
                    overlap_chunk = []
                    overlap_len = 0
                    for s in reversed(current_chunk):
                        if overlap_len + len(s) + 1 <= overlap:
                            overlap_chunk.insert(0, s)
                            overlap_len += len(s) + 1
                        else:
                            break
                    current_chunk = overlap_chunk
                    current_len = overlap_len

                current_chunk.append(sentence)
                current_len += len(sentence) + 1 # +1 for word space

            if current_chunk:
                chunks.append(self._create_chunk_dict(current_chunk, page_num, chunk_index, is_ocr))
                chunk_index += 1

        return chunks

    def _create_chunk_dict(self, sentence_list: List[str], page_num: int, index: int, is_ocr: bool) -> Dict[str, Any]:
        content = " ".join(sentence_list)
        return {
            "chunk_index": index,
            "content": content,
            "token_count": len(content.split()), # Rough fallback token estimate
            "language": self.detect_language(content),
            "metadata": {
                "page": page_num,
                "is_ocr": is_ocr,
                "length": len(content)
            }
        }

document_processing_service = DocumentProcessingService()
