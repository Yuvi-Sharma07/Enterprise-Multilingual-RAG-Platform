class RAGException(Exception):
    """Base exception for all system-specific errors."""
    def __init__(self, message: str, status_code: int = 500):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class AuthenticationException(RAGException):
    def __init__(self, message: str = "Invalid credentials"):
        super().__init__(message, status_code=401)


class UnauthorizedException(RAGException):
    def __init__(self, message: str = "Permission denied"):
        super().__init__(message, status_code=403)


class EntityNotFoundException(RAGException):
    def __init__(self, message: str = "Requested resource not found"):
        super().__init__(message, status_code=404)


class DuplicateEntityException(RAGException):
    def __init__(self, message: str = "Resource already exists"):
        super().__init__(message, status_code=400)


class ProcessingException(RAGException):
    def __init__(self, message: str):
        super().__init__(message, status_code=500)


class VectorStoreException(RAGException):
    def __init__(self, message: str):
        super().__init__(message, status_code=500)


class LLMException(RAGException):
    def __init__(self, message: str):
        super().__init__(message, status_code=500)
