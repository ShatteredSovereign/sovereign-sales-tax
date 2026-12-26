# Benchmarks

Reproducible benchmark command:

```bash
npm run build && npm run benchmark
```

## Measured Results (Node.js 22, Linux x86_64)

| Workload | Records | Measured Time | Throughput |
| --- | ---: | ---: | ---: |
| `computeLineTaxCents` LA Orleans integer-cent tax | 10,000 lines | 24.9 ms | ~400,802 lines/sec |
| `evaluateNexus` rolling destination sales | 5,000 sales / 51 jurisdictions | 16.2 ms | ~62 full-table evaluations/sec |
