export default {
  test: {
    // Keep DOM-heavy suites within the CPU and memory available on local and CI runners.
    maxWorkers: 2,
  },
};
