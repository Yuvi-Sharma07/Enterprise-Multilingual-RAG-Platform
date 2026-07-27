import logging
import sys
from contextvars import ContextVar
import json
from datetime import datetime

# Context variable for Request ID to track logs across operations
request_id_var: ContextVar[str] = ContextVar("request_id", default="-")

class StructuredJsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        log_data = {
            "timestamp": datetime.utcnow().isoformat() + "Z",
            "level": record.levelname,
            "message": record.getMessage(),
            "logger": record.name,
            "request_id": request_id_var.get(),
            "filename": record.filename,
            "lineno": record.lineno,
        }
        if record.exc_info:
            log_data["exception"] = self.formatException(record.exc_info)
        return json.dumps(log_data)

class ConsoleFormatter(logging.Formatter):
    """A human-readable console formatter that displays Request IDs."""
    def format(self, record: logging.LogRecord) -> str:
        req_id = request_id_var.get()
        req_id_str = f" [{req_id}]" if req_id != "-" else ""
        log_fmt = f"%(asctime)s | %(levelname)-8s | %(name)s{req_id_str} | %(message)s"
        formatter = logging.Formatter(log_fmt, datefmt="%Y-%m-%d %H:%M:%S")
        return formatter.format(record)

def setup_logging(log_level: str = "INFO"):
    logger = logging.getLogger()
    logger.setLevel(log_level)

    # Remove all existing handlers
    for handler in logger.handlers[:]:
        logger.removeHandler(handler)

    # Add console handler
    console_handler = logging.StreamHandler(sys.stdout)
    
    # We can default to ConsoleFormatter for development readability,
    # or StructuredJsonFormatter for production log aggregation.
    console_handler.setFormatter(ConsoleFormatter())
    logger.addHandler(console_handler)

    # Suppress verbose logs from third-party libraries
    logging.getLogger("uvicorn.access").setLevel(logging.WARNING)
    logging.getLogger("chromadb").setLevel(logging.WARNING)
    logging.getLogger("urllib3").setLevel(logging.WARNING)

# Initialize logging immediately
setup_logging()
