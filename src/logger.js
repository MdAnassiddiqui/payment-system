/**
 * Logger utility for payment processing system
 * Provides structured logging for tracking payment lifecycle events
 */

const LOG_LEVELS = {
  DEBUG: 'DEBUG',
  INFO: 'INFO',
  WARN: 'WARN',
  ERROR: 'ERROR',
};

class Logger {
  constructor(context = '') {
    this.context = context;
    this.logLevel = process.env.LOG_LEVEL || LOG_LEVELS.INFO;
  }

  _shouldLog(level) {
    const levels = [LOG_LEVELS.DEBUG, LOG_LEVELS.INFO, LOG_LEVELS.WARN, LOG_LEVELS.ERROR];
    return levels.indexOf(level) >= levels.indexOf(this.logLevel);
  }

  _formatLog(level, message, data = {}) {
    const timestamp = new Date().toISOString();
    return {
      timestamp,
      level,
      context: this.context,
      message,
      ...data,
    };
  }

  debug(message, data = {}) {
    if (this._shouldLog(LOG_LEVELS.DEBUG)) {
      console.log(JSON.stringify(this._formatLog(LOG_LEVELS.DEBUG, message, data)));
    }
  }

  info(message, data = {}) {
    if (this._shouldLog(LOG_LEVELS.INFO)) {
      console.log(JSON.stringify(this._formatLog(LOG_LEVELS.INFO, message, data)));
    }
  }

  warn(message, data = {}) {
    if (this._shouldLog(LOG_LEVELS.WARN)) {
      console.warn(JSON.stringify(this._formatLog(LOG_LEVELS.WARN, message, data)));
    }
  }

  error(message, error, data = {}) {
    if (this._shouldLog(LOG_LEVELS.ERROR)) {
      const errorData = error instanceof Error
        ? { errorName: error.name, errorMessage: error.message, stack: error.stack }
        : { error };
      console.error(JSON.stringify(this._formatLog(LOG_LEVELS.ERROR, message, { ...errorData, ...data })));
    }
  }
}

module.exports = Logger;
