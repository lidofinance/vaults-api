import { DataSource, EntityManager } from 'typeorm';
import { ReportEntity, ReportLeafEntity } from 'db/report-db/entities';
import { VaultEntity, VaultMemberEntity, VaultReportStatEntity, VaultStateEntity } from './entities';
import { buildFormattedVaultsQuery, buildVaultsBaseQuery } from './vault-db.queries';

describe('buildVaultsBaseQuery role validation', () => {
  const memberAddress = '0x' + '1'.repeat(40);

  it.each(['invalidRole', 'vaults.Permissions.burn', 'constructor', 'toString', '__proto__'])(
    'rejects unsupported role %s before building a query',
    (memberRole) => {
      expect(() => buildVaultsBaseQuery({} as EntityManager, { memberAddress, memberRole })).toThrow(
        `Unsupported role: ${memberRole}`,
      );
    },
  );
});

// Build real PostgreSQL SQL using TypeORM metadata without connecting to a database.
class QueryTestDataSource extends DataSource {
  async prepareMetadata(): Promise<void> {
    await this.buildMetadatas();
  }
}

describe('buildVaultsBaseQuery historical disconnected vaults', () => {
  const dataSource = new QueryTestDataSource({
    type: 'postgres',
    entities: [VaultEntity, VaultStateEntity, VaultMemberEntity, VaultReportStatEntity, ReportEntity, ReportLeafEntity],
  });
  const vaultAddress = '0x483F347e3A986e3D85952B8F1dF84698BDeD28F8';
  const memberAddress = '0x' + '1'.repeat(40);

  beforeAll(async () => {
    await dataSource.prepareMetadata();
  });

  it('uses vaults as the base table and a left join to preserve disconnected vaults without state', () => {
    const qb = buildVaultsBaseQuery(dataSource.manager, { includeDisconnected: true, vaultAddress });
    const [sql, parameters] = buildFormattedVaultsQuery(dataSource.manager, qb.limit(1)).getQueryAndParameters();

    expect(sql).toContain(
      'FROM "vaults" "vault" LEFT JOIN "vault_states" "state" ON "state"."vault_id" = "vault"."id"',
    );
    expect(sql).toContain('WHERE ("vault"."is_disconnected" = true OR "state"."id" IS NOT NULL)');
    expect(sql).toContain('AND LOWER("vault"."address") = LOWER(');
    expect(sql).not.toContain('"vault"."is_disconnected" = false');
    expect(parameters).toContain(vaultAddress);
    expect(sql).toContain('"state"."total_value" AS "totalValue"');
    expect(sql).toContain('report_metrics.rebase_reward AS "rebaseReward"');
    expect(sql).toContain('jsonb_build_object(');
  });

  it('continues to require state for connected vaults and excludes disconnected vaults from the public list', () => {
    const sql = buildVaultsBaseQuery(dataSource.manager).getQuery();

    expect(sql).toContain(
      'WHERE ("vault"."is_disconnected" = true OR "state"."id" IS NOT NULL) AND "vault"."is_disconnected" = false',
    );
  });

  it.each([undefined, 'burn'])('preserves personal view ownership filtering (role: %s)', (memberRole) => {
    const qb = buildVaultsBaseQuery(dataSource.manager, { includeDisconnected: true, memberAddress, memberRole });
    const [sql, parameters] = qb.getQueryAndParameters();

    expect(sql).toContain('WHERE ("vault"."is_disconnected" = true OR "state"."id" IS NOT NULL) AND');
    expect(sql).not.toContain('"vault"."is_disconnected" = false');
    expect(sql).toContain('LOWER("vault"."effective_owner_address") = LOWER("vault"."members_owner_address")');
    expect(parameters).toContain(memberAddress);
    if (memberRole) {
      expect(sql).toContain('INNER JOIN "vault_members" "member"');
      expect(sql).toContain('LOWER("member"."address")');
    } else {
      expect(sql).toContain('LOWER("vault"."effective_owner_address") = LOWER(');
      expect(sql).toContain('EXISTS (');
    }
  });
});
