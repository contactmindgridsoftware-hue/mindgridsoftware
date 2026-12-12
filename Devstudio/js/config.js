/* Single control key: set RESTRICT_INSPECT to 1 to restrict browser inspect/source, or any other value (e.g. 0) to allow */
(function (root) {
  root.__STUDIO_CONFIG = {
    RESTRICT_INSPECT: 0
  };
})(typeof window !== 'undefined' ? window : globalThis);
