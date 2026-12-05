export default {
  test: {
    // Keep DOM-heavy suites within the CPU and memory available on local and CI runners.
    maxWorkers: 2,
    testTimeout: 15_000,
    hookTimeout: 15_000,
  },
};
