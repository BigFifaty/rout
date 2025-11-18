/**
 * Console bridge that captures console.log, warn, and error calls
 * into a ring buffer for debugging in release builds.
 *
 * Maintains last 500 log lines for viewing in debug UI.
 */

const MAX_LOGS = 500;
const logBuffer: string[] = [];

// Store original console methods
const originalConsole = {
  log: console.log,
  warn: console.warn,
  error: console.error,
};

/**
 * Format a timestamp for log entries
 */
function getTimestamp(): string {
  const now = new Date();
  return now.toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    fractionalSecondDigits: 3
  });
}

/**
 * Add a log entry to the ring buffer
 */
function addToBuffer(level: string, args: any[]) {
  const timestamp = getTimestamp();
  const message = args
    .map((arg) => {
      if (typeof arg === "object") {
        try {
          return JSON.stringify(arg);
        } catch {
          return String(arg);
        }
      }
      return String(arg);
    })
    .join(" ");

  const logEntry = `[${timestamp}] ${level.toUpperCase()}: ${message}`;

  logBuffer.push(logEntry);

  // Keep only last MAX_LOGS entries (ring buffer)
  if (logBuffer.length > MAX_LOGS) {
    logBuffer.shift();
  }
}

/**
 * Override console methods to capture logs
 */
console.log = function (...args: any[]) {
  addToBuffer("log", args);
  originalConsole.log.apply(console, args);
};

console.warn = function (...args: any[]) {
  addToBuffer("warn", args);
  originalConsole.warn.apply(console, args);
};

console.error = function (...args: any[]) {
  addToBuffer("error", args);
  originalConsole.error.apply(console, args);
};

/**
 * Get all captured logs
 */
export function getLogs(): string[] {
  return [...logBuffer];
}

/**
 * Get logs as a single string (useful for copying)
 */
export function getLogsAsString(): string {
  return logBuffer.join("\n");
}

/**
 * Clear all captured logs
 */
export function clearLogs(): void {
  logBuffer.length = 0;
}

/**
 * Get the number of logs currently in the buffer
 */
export function getLogCount(): number {
  return logBuffer.length;
}

// Log that the console bridge is active
console.log("Console bridge initialized - capturing logs to buffer");
