export function sendResponse(res, { statusCode = 200, success = true, message, data = null }) {
  return res.status(statusCode).json({
    success,
    message,
    timestamp: new Date().toISOString(),
    data,
  });
}
