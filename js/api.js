/* A small API: it checks the login, answers from cache, and queries the database only when it must. */
function createApi() {
  const requests = [];
  let cached = false;
  let queries = 0;

  return {
    requests,

    send(action) {
      let result = cached ? "cached" : "loaded";
      if (action === "anonymous") result = "refused";
      if (action === "save") result = "saved";
      const request = { action, result, arrived: false };
      requests.push(request);
      return request;
    },

    arrive(request) {
      request.arrived = true;
      if (request.result === "loaded" || request.result === "saved") {
        queries += 1;
        // Saving clears the cache, so nobody is shown the old page.
        cached = request.result === "loaded";
      }
    },

    queries: () => queries,
  };
}

if (typeof module !== "undefined") module.exports = { createApi };
