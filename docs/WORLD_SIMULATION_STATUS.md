# World Simulation — IN DEVELOPMENT
Branch: feature/061-world-simulation
Base: c0f1f8e7b0c9b057b6e84b0e8581d712e7194195

## Stage B
New implementation, not a reconstruction of the unavailable original ZIP.
Local Node v22.16.0: 25/25 isolated tests, 0 failures. Synthetic 120 historical records, 1 live record: capacity predicate accepts a fresh ID; rejects historical ID reuse. The engine is unchanged. No long-term campaign, full regression suite, or CI result is asserted.

## Stage A findings
- lifecycle.js: birth checks total NPC count (100), living count (20), local population (<5), shelter, supply >=4, tension <=4, annual birth interval per settlement; day tick every 90 days. Actual birth also registers family; uses resident-day identifier.
- validation.js and kinship.js require all historical references in state.npcs, including family.people, succession, lineage and birth history. Removing records without coordinated change breaks these invariants.
- recordDeath records death, closes family relations and calls settleResidentEstate for nonhero; settleResidentEstate does not record an explicit completed receipt.
- households.js handleFamilyDeath routes empty-home assets to state.hero when the deceased is the controlled hero. Specialized regression still required.
- archive.js is gzip transport, not NPC cold storage.
- time.js uses minute timestamps, 1440 minutes/day, 365 days/year.

## Remaining
Complete audit, real-engine adapter, authoritative finalized-operation receipt, integration patch to global validation and lifecycle, migration, estate regression, generation campaigns, all requested long-term checkpoints. No READY FOR INTEGRATION.
