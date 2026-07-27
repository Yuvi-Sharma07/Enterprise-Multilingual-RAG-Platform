import time
import uuid
import logging
from fastapi import Request, Response
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse
from app.core.logging import request_id_var
from app.core.exceptions import RAGException

logger = logging.getLogger("app.middleware")

class ObservabilityAndExceptionMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next) -> Response:
        start_time = time.time()
        
        # 1. Extract or generate Request ID
        request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
        request_id_token = request_id_var.set(request_id)
        
        try:
            # 2. Proceed with request execution
            logger.info(f"Incoming request: {request.method} {request.url.path}")
            response = await call_next(request)
            
            latency = (time.time() - start_time) * 1000
            logger.info(
                f"Completed request: {request.method} {request.url.path} | "
                f"Status: {response.status_code} | Latency: {latency:.2f}ms"
            )
            
            # Add Request ID to Response Headers for diagnostic purposes
            response.headers["X-Request-ID"] = request_id
            return response
            
        except Exception as exc:
            # 3. Global Exception Handler
            latency = (time.time() - start_time) * 1000
            
            if isinstance(exc, RAGException):
                status_code = exc.status_code
                message = exc.message
            else:
                status_code = 500
                message = "An internal server error occurred."
                logger.error(
                    f"Unhandled exception during {request.method} {request.url.path} | "
                    f"Latency: {latency:.2f}ms", 
                    exc_info=True
                )
            
            return JSONResponse(
                status_code=status_code,
                content={
                    "error": exc.__class__.__name__,
                    "message": message,
                    "request_id": request_id
                },
                headers={"X-Request-ID": request_id}
            )
            
        finally:
            # Clear request context to avoid context leaks across requests
            request_id_var.reset(request_id_token)
