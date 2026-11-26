/**
 * 404 Not Found handler
 */

import { formatError } from '../utils/responseFormatter.js';
import { HTTP_STATUS, ERROR_CODES } from '../utils/constants.js';

/**
 * Handle 404 - Not Found
 */
export const notFoundHandler = (req, res) => {
  return formatError(
    res,
    HTTP_STATUS.NOT_FOUND,
    `Route ${req.method} ${req.url} not found`,
    ERROR_CODES.NOT_FOUND
  );
};

export default notFoundHandler;
