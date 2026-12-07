// Error carrying an HTTP status code, rendered by errorMiddleware.
// `details` (optional object) is merged into the JSON response, e.g. { duplicateOf: {...} }.
class ErrorResponse extends Error {
  constructor(message, statusCode = 500, details = null) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
  }
}

module.exports = ErrorResponse;
