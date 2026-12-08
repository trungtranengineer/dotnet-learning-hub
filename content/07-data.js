DN.track({
  id: 'data',
  title: 'Data Access',
  ns: 'Data',
  stage: 'Building applications',
  blurb: 'ADO.NET, Entity Framework Core from first migration to performance tuning, Dapper, transactions, distributed caching and NoSQL.',
  topics: [
    {
      id: 'ado-net',
      title: 'ADO.NET basics',
      level: 1,
      tags: ['ado.net', 'sql', 'parameters'],
      summary: 'ADO.NET is the low-level data API every ORM builds on: a connection, a command, parameters and a data reader. Knowing it explains what EF Core and Dapper do for you.',
      points: [
        'Providers: `Microsoft.Data.SqlClient` (SQL Server), `Npgsql` (PostgreSQL), `MySqlConnector`, `Microsoft.Data.Sqlite`.',
        'Always use parameters. Concatenating input into SQL invites SQL injection.',
        'Connections are pooled: open late, close early, and `using` returns them to the pool.',
        '`DbDataSource` (.NET 7+) is a modern factory for connections and commands, registered once in DI.'
      ],
      code: [{ src: c`
await using var conn = new SqlConnection(connectionString);
await conn.OpenAsync(ct);

await using var cmd = new SqlCommand(
    "SELECT Id, Name, Price FROM Products WHERE Price < @max ORDER BY Price", conn);
cmd.Parameters.Add(new SqlParameter("@max", SqlDbType.Decimal) { Value = 50m });

await using var reader = await cmd.ExecuteReaderAsync(ct);
var products = new List<Product>();
while (await reader.ReadAsync(ct))
{
    products.Add(new Product(
        reader.GetInt32(0),
        reader.GetString(1),
        reader.GetDecimal(2)));
}

// Never do this:
// var sql = $"SELECT * FROM Users WHERE Name = '{input}'";
` }],
      qa: [['What does connection pooling mean for how you write data code?', 'Opening a pooled connection is cheap, so open it just before use and dispose it promptly; disposing returns it to the pool rather than closing the socket.']],
      related: ['dapper', 'efcore-basics', 'owasp-aspnet']
    },
    {
      id: 'efcore-basics',
      title: 'EF Core basics',
      level: 1,
      tags: ['ef core', 'orm', 'dbcontext', 'migrations'],
      summary: 'Entity Framework Core maps C# classes to database tables. A `DbContext` tracks entities, translates LINQ to SQL and saves changes in one transaction. Migrations evolve the schema from your model.',
      points: [
        '`DbSet<T>` properties expose tables; `SaveChangesAsync` writes all tracked changes in one transaction.',
        'Register with `AddDbContext<T>` (scoped lifetime) and a provider such as `UseSqlServer` or `UseNpgsql`.',
        '`dotnet ef migrations add Name` creates a migration; `dotnet ef database update` applies it.',
        'Conventions infer keys (`Id` or `<Type>Id`), relationships and column types; override with the Fluent API.',
        'Install the tools with `dotnet tool install --global dotnet-ef`.'
      ],
      code: [{ name: 'ShopDb.cs', src: c`
public sealed class ShopDb(DbContextOptions<ShopDb> options) : DbContext(options)
{
    public DbSet<Product> Products => Set<Product>();
    public DbSet<Order> Orders => Set<Order>();

    protected override void OnModelCreating(ModelBuilder b) =>
        b.ApplyConfigurationsFromAssembly(typeof(ShopDb).Assembly);
}

public class Product
{
    public int Id { get; set; }
    public required string Name { get; set; }
    public decimal Price { get; set; }
}

// CRUD
db.Products.Add(new Product { Name = "Mug", Price = 9.5m });
await db.SaveChangesAsync(ct);

var cheap = await db.Products.Where(p => p.Price < 10).OrderBy(p => p.Name).ToListAsync(ct);

var mug = await db.Products.FindAsync([1], ct);
mug!.Price = 11m;                      // tracked: change detected automatically
await db.SaveChangesAsync(ct);         // UPDATE Products SET Price = 11 WHERE Id = 1
` }, { name: 'Terminal', lang: 'sh', src: c`
dotnet tool install --global dotnet-ef
dotnet ef migrations add InitialCreate
dotnet ef database update
dotnet ef migrations script --idempotent -o deploy.sql
` }],
      qa: [['What does SaveChanges do with several modified entities?', 'It detects all tracked changes and writes them in a single database transaction, so they all succeed or all roll back.']],
      related: ['efcore-modeling', 'efcore-relationships', 'unit-of-work', 'repository']
    },
    {
      id: 'efcore-modeling',
      title: 'EF Core modeling',
      level: 2,
      tags: ['fluent api', 'configuration', 'value converters'],
      summary: 'Configure the mapping explicitly with `IEntityTypeConfiguration<T>` classes: keys, column types, indexes, relationships, owned and complex types, and value converters.',
      points: [
        'Keep configuration out of entities: one configuration class per entity, applied with `ApplyConfigurationsFromAssembly`.',
        'Always set precision for decimals and max lengths for strings to avoid huge default columns.',
        '**Complex types** (EF Core 8+) map value objects like `Address` into the owner table without their own key.',
        '**Value converters** map types the database does not know, such as strongly typed IDs or enums stored as strings.',
        'Private setters and backing fields let entities protect invariants while EF still materialises them.'
      ],
      code: [{ src: c`
public readonly record struct OrderId(Guid Value);

public sealed class OrderConfiguration : IEntityTypeConfiguration<Order>
{
    public void Configure(EntityTypeBuilder<Order> b)
    {
        b.ToTable("Orders");
        b.HasKey(o => o.Id);
        b.Property(o => o.Id).HasConversion(id => id.Value, v => new OrderId(v));
        b.Property(o => o.Status).HasConversion<string>().HasMaxLength(20);
        b.Property(o => o.Total).HasPrecision(18, 2);
        b.Property(o => o.CustomerEmail).HasMaxLength(256).IsRequired();
        b.HasIndex(o => new { o.CustomerEmail, o.CreatedAt });

        b.ComplexProperty(o => o.ShippingAddress, a =>
        {
            a.Property(x => x.Street).HasMaxLength(200);
            a.Property(x => x.City).HasMaxLength(100);
        });

        b.HasMany(o => o.Lines).WithOne().HasForeignKey("OrderId").OnDelete(DeleteBehavior.Cascade);
        b.Navigation(o => o.Lines).UsePropertyAccessMode(PropertyAccessMode.Field);
    }
}
` }],
      qa: [['Why always configure decimal precision in EF Core?', 'Without it the provider uses a default (for SQL Server decimal(18,2) with a warning), which may silently truncate values or not match business rules.']],
      related: ['efcore-basics', 'ddd-entities-value-objects']
    },
    {
      id: 'efcore-relationships',
      title: 'Relationships and loading',
      level: 2,
      tags: ['include', 'n+1', 'lazy loading'],
      summary: 'EF Core maps one-to-one, one-to-many and many-to-many relationships. Related data loads eagerly with `Include`, explicitly on demand, or lazily (opt-in), and the choice decides how many queries run.',
      points: [
        '**Eager**: `Include(o => o.Lines).ThenInclude(l => l.Product)` loads in the same query.',
        '**Projection** with `Select` loads only the columns you need and is usually best for read endpoints.',
        '**Lazy loading** (proxies) runs a query on first access to a navigation, which easily causes the **N+1 problem**.',
        'Many-to-many works without a join entity class; EF creates the join table.',
        'Large `Include` graphs can explode row counts (cartesian explosion); use `AsSplitQuery()`.'
      ],
      code: [{ src: c`
// N+1: one query for orders, then one per order for its customer
var orders = await db.Orders.ToListAsync(ct);
foreach (var o in orders) Console.WriteLine(o.Customer.Name);   // with lazy loading: N extra queries

// Eager loading: one query (or a few with split queries)
var withLines = await db.Orders
    .Include(o => o.Customer)
    .Include(o => o.Lines).ThenInclude(l => l.Product)
    .AsSplitQuery()
    .ToListAsync(ct);

// Projection: only what the screen needs
var summaries = await db.Orders
    .Select(o => new OrderSummary(o.Id, o.Customer.Name, o.Lines.Count, o.Total))
    .ToListAsync(ct);

// Many-to-many without a join entity
public class Post { public int Id { get; set; } public List<Tag> Tags { get; } = []; }
public class Tag  { public int Id { get; set; } public List<Post> Posts { get; } = []; }
` }],
      qa: [['What is the N+1 query problem?', 'Loading a list with one query and then running one additional query per item to load related data, so N items cause N+1 round trips.']],
      related: ['efcore-performance', 'efcore-basics']
    },
    {
      id: 'efcore-performance',
      title: 'EF Core performance',
      level: 3,
      tags: ['no tracking', 'compiled queries', 'executeupdate', 'performance'],
      summary: 'Most EF Core slowness comes from loading too much or tracking what you only read. A few habits fix the majority of problems.',
      points: [
        'Use `AsNoTracking()` (or project with `Select`) for read-only queries; tracking costs memory and CPU.',
        '`ExecuteUpdateAsync` and `ExecuteDeleteAsync` (EF Core 7+) change many rows in one statement without loading them.',
        '`AddDbContextPool` reuses context instances; compiled queries (`EF.CompileAsyncQuery`) skip query translation on hot paths.',
        'Page with `Skip`/`Take` or, better for deep pages, keyset pagination (`Where(x => x.Id > lastId)`).',
        'Log SQL with `LogTo` in development (add `EnableSensitiveDataLogging` to include parameter values), and check the query plan for slow queries.',
        'Batch inserts happen automatically in `SaveChanges`; for millions of rows, use bulk copy (`SqlBulkCopy`, EFCore.BulkExtensions).'
      ],
      code: [{ src: c`
// Read-only list
var products = await db.Products.AsNoTracking()
    .Where(p => p.CategoryId == categoryId)
    .OrderBy(p => p.Id)
    .Select(p => new ProductCard(p.Id, p.Name, p.Price))
    .ToListAsync(ct);

// Bulk update and delete without loading entities
await db.Products.Where(p => p.CategoryId == 7)
    .ExecuteUpdateAsync(s => s.SetProperty(p => p.Price, p => p.Price * 1.1m), ct);
await db.Sessions.Where(s => s.ExpiresAt < now).ExecuteDeleteAsync(ct);

// Keyset pagination
var next = await db.Orders.AsNoTracking()
    .Where(o => o.Id > lastSeenId)
    .OrderBy(o => o.Id)
    .Take(50)
    .ToListAsync(ct);

// Compiled query for a hot path
private static readonly Func<ShopDb, int, CancellationToken, Task<Product?>> ById =
    EF.CompileAsyncQuery((ShopDb db, int id, CancellationToken ct) => db.Products.FirstOrDefault(p => p.Id == id));

builder.Services.AddDbContextPool<ShopDb>(o => o.UseNpgsql(conn).LogTo(Console.WriteLine, LogLevel.Information));
` }],
      warn: '`ExecuteUpdate` and `ExecuteDelete` bypass the change tracker, interceptors that rely on it, and concurrency tokens. Entities already loaded in the context will be stale.',
      qa: [['When should you use AsNoTracking?', 'For queries whose results you will not modify and save, such as read endpoints and reports; it saves the cost of snapshotting and identity resolution.']],
      related: ['efcore-relationships', 'ienumerable-iqueryable', 'performance-mindset']
    },
    {
      id: 'efcore-concurrency',
      title: 'Optimistic concurrency',
      level: 3,
      tags: ['concurrency', 'rowversion', 'conflicts'],
      summary: 'Optimistic concurrency detects lost updates: EF includes a concurrency token in the `WHERE` clause of updates, and if another user changed the row, zero rows match and EF throws `DbUpdateConcurrencyException`.',
      points: [
        'SQL Server: a `rowversion` column mapped with `[Timestamp]` or `IsRowVersion()`.',
        'PostgreSQL: map the system column `xmin` as a concurrency token (Npgsql supports this out of the box).',
        'Handle the exception: reload and retry, merge, or return 409 Conflict to the client.',
        'For APIs, send the version to the client (ETag or a field) and require it on updates.'
      ],
      code: [{ src: c`
public class Product
{
    public int Id { get; set; }
    public decimal Price { get; set; }
    [Timestamp] public byte[] Version { get; set; } = [];
}

public async Task<IResult> UpdatePrice(int id, UpdatePrice body, ShopDb db, CancellationToken ct)
{
    var product = await db.Products.FindAsync([id], ct);
    if (product is null) return Results.NotFound();

    db.Entry(product).Property(p => p.Version).OriginalValue = body.Version;   // client's version
    product.Price = body.Price;
    try
    {
        await db.SaveChangesAsync(ct);   // UPDATE ... WHERE Id = @id AND Version = @originalVersion
        return Results.Ok(new { product.Version });
    }
    catch (DbUpdateConcurrencyException)
    {
        return Results.Conflict("The product was changed by someone else. Reload and try again.");
    }
}

public record UpdatePrice(decimal Price, byte[] Version);
` }],
      qa: [['How does EF Core detect a concurrency conflict?', 'It adds the original concurrency token value to the UPDATE or DELETE WHERE clause; if the affected row count is zero, someone else changed the row and EF throws DbUpdateConcurrencyException.']],
      related: ['transactions', 'ddd-aggregates']
    },
    {
      id: 'efcore-advanced',
      title: 'EF Core advanced features',
      level: 3,
      tags: ['query filters', 'interceptors', 'raw sql', 'json columns'],
      summary: 'Global query filters, interceptors, shadow properties, raw SQL and JSON columns cover multi-tenancy, soft delete, auditing and cases LINQ cannot express.',
      points: [
        '**Global query filters** apply a `Where` to every query on an entity: soft delete, tenant isolation. EF Core 10 adds named filters you can disable individually.',
        '**Interceptors** (`SaveChangesInterceptor`, `DbCommandInterceptor`) hook into saving and commands for auditing or soft delete.',
        '**Shadow properties** exist in the model and database but not on the class (`CreatedBy`, `TenantId`).',
        '**Raw SQL**: `FromSql($"...")` parameterises interpolated values automatically; `SqlQuery<T>` maps unmapped types.',
        '**JSON columns** (`ToJson()`, or complex types in EF Core 10) store owned collections as JSON and query into them.'
      ],
      code: [{ src: c`
public sealed class AuditInterceptor(TimeProvider time, ICurrentUser user) : SaveChangesInterceptor
{
    public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
        DbContextEventData e, InterceptionResult<int> result, CancellationToken ct = default)
    {
        foreach (var entry in e.Context!.ChangeTracker.Entries<IAuditable>())
        {
            if (entry.State == EntityState.Added) entry.Property("CreatedBy").CurrentValue = user.Id;
            if (entry.State is EntityState.Added or EntityState.Modified)
                entry.Entity.UpdatedAt = time.GetUtcNow();
            if (entry.State == EntityState.Deleted && entry.Entity is ISoftDelete sd)
            {
                entry.State = EntityState.Modified;      // soft delete instead
                sd.IsDeleted = true;
            }
        }
        return base.SavingChangesAsync(e, result, ct);
    }
}

protected override void OnModelCreating(ModelBuilder b)
{
    b.Entity<Order>().HasQueryFilter(o => !o.IsDeleted && o.TenantId == _tenant.Id);
    b.Entity<Order>().Property<string>("CreatedBy").HasMaxLength(64);     // shadow property
}

// Raw SQL, safely parameterised
var top = await db.Products
    .FromSql($"SELECT * FROM Products WHERE CONTAINS(Name, {term})")
    .AsNoTracking().ToListAsync(ct);

var everything = await db.Orders.IgnoreQueryFilters().CountAsync(ct);
` }],
      qa: [['Is FromSql with an interpolated string vulnerable to SQL injection?', 'No. FromSql takes a FormattableString and turns each interpolated value into a DbParameter. FromSqlRaw with string concatenation is the risky variant.']],
      related: ['efcore-modeling', 'decorator', 'unit-of-work']
    },
    {
      id: 'dapper',
      title: 'Dapper',
      level: 2,
      tags: ['dapper', 'micro-orm', 'sql'],
      summary: 'Dapper is a micro-ORM: you write SQL, it maps results to objects with almost no overhead. Teams often pair EF Core for writes with Dapper for complex or hot read queries.',
      points: [
        'Extension methods on `IDbConnection`: `QueryAsync<T>`, `QuerySingleOrDefaultAsync<T>`, `ExecuteAsync`.',
        'Parameters come from anonymous objects and are always sent as SQL parameters.',
        'Multi-mapping (`splitOn`) maps joined rows into object graphs; `QueryMultiple` reads several result sets.',
        'No change tracking, migrations or LINQ: full control, full responsibility.',
        'Dapper.AOT adds a source generator for Native AOT support.'
      ],
      code: [{ src: c`
public sealed class OrderQueries(NpgsqlDataSource db)
{
    public async Task<IReadOnlyList<OrderRow>> RecentAsync(string customerId, int take)
    {
        await using var conn = await db.OpenConnectionAsync();
        var rows = await conn.QueryAsync<OrderRow>("""
            SELECT o.id, o.total, o.created_at AS CreatedAt, COUNT(l.id) AS LineCount
            FROM orders o
            LEFT JOIN order_lines l ON l.order_id = o.id
            WHERE o.customer_id = @customerId
            GROUP BY o.id
            ORDER BY o.created_at DESC
            LIMIT @take
            """, new { customerId, take });
        return rows.AsList();
    }

    public async Task<int> CancelAsync(Guid id)
    {
        await using var conn = await db.OpenConnectionAsync();
        return await conn.ExecuteAsync(
            "UPDATE orders SET status = 'Cancelled' WHERE id = @id AND status = 'Pending'", new { id });
    }
}

public sealed record OrderRow(Guid Id, decimal Total, DateTime CreatedAt, long LineCount);
` }],
      qa: [['When would you choose Dapper over EF Core?', 'For read-heavy or complex SQL where you want exact control and minimal overhead, such as reporting queries, while EF Core handles writes and the domain model.']],
      related: ['ado-net', 'cqrs', 'efcore-performance']
    },
    {
      id: 'transactions',
      title: 'Transactions',
      level: 2,
      tags: ['transactions', 'acid', 'isolation'],
      summary: 'A transaction makes several changes atomic: all commit or none do. `SaveChanges` already uses one; open an explicit transaction when one unit of work spans several saves or raw SQL.',
      points: [
        '`await using var tx = await db.Database.BeginTransactionAsync()`, then `CommitAsync`; disposing without commit rolls back.',
        'With retrying execution strategies (`EnableRetryOnFailure`), wrap the whole transaction in `strategy.ExecuteAsync`.',
        'Isolation levels trade consistency for concurrency: Read Committed (default), Snapshot, Repeatable Read, Serializable.',
        '`TransactionScope` is ambient and convenient, but needs `TransactionScopeAsyncFlowOption.Enabled` for async and can escalate to distributed transactions.',
        'Transactions do not span services. Across services, use the **Outbox** and **Saga** patterns.'
      ],
      code: [{ src: c`
var strategy = db.Database.CreateExecutionStrategy();
await strategy.ExecuteAsync(async () =>
{
    await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);

    var from = await db.Accounts.SingleAsync(a => a.Id == fromId, ct);
    var to = await db.Accounts.SingleAsync(a => a.Id == toId, ct);
    from.Withdraw(amount);
    to.Deposit(amount);
    await db.SaveChangesAsync(ct);

    var message = $"Transfer {amount} from {fromId} to {toId}";
    await db.Database.ExecuteSqlAsync($"INSERT INTO AuditLog (Message) VALUES ({message})", ct);

    await tx.CommitAsync(ct);          // both changes or neither
});
` }],
      qa: [['Why can you not use a database transaction across two microservices?', 'Each service owns its own database, and distributed transactions (2PC) are slow, fragile and often unsupported; use outbox and saga patterns for eventual consistency instead.']],
      related: ['unit-of-work', 'outbox', 'saga', 'efcore-concurrency']
    },
    {
      id: 'redis-cache',
      title: 'Redis and distributed caching',
      level: 2,
      tags: ['redis', 'idistributedcache', 'caching'],
      summary: 'A distributed cache is shared by every app instance and survives restarts. Redis is the usual choice, used through `IDistributedCache`, `HybridCache`, or StackExchange.Redis directly for richer data structures.',
      points: [
        '`AddStackExchangeRedisCache` registers `IDistributedCache` backed by Redis.',
        'Store serialized data with absolute or sliding expiry; always set an expiry.',
        'StackExchange.Redis gives you hashes, sorted sets, pub/sub, Lua scripts and atomic counters. Share one `ConnectionMultiplexer` per app.',
        'Plan for a cache outage: the app should still work, only slower.',
        'Valkey and Garnet (Microsoft) are Redis-protocol-compatible servers.'
      ],
      code: [{ src: c`
builder.Services.AddStackExchangeRedisCache(o => o.Configuration = builder.Configuration.GetConnectionString("Redis"));
builder.Services.AddSingleton<IConnectionMultiplexer>(_ =>
    ConnectionMultiplexer.Connect(builder.Configuration.GetConnectionString("Redis")!));

public sealed class ProductCache(IDistributedCache cache, IProductRepository repo)
{
    public async Task<Product?> GetAsync(int id, CancellationToken ct)
    {
        var key = $"product:{id}";
        var cached = await cache.GetStringAsync(key, ct);
        if (cached is not null) return JsonSerializer.Deserialize<Product>(cached);

        var product = await repo.FindAsync(id, ct);
        if (product is not null)
            await cache.SetStringAsync(key, JsonSerializer.Serialize(product),
                new DistributedCacheEntryOptions { AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(10) }, ct);
        return product;
    }
}

// Atomic counter and leaderboard with StackExchange.Redis
var redis = mux.GetDatabase();
long views = await redis.StringIncrementAsync($"views:{id}");
await redis.SortedSetIncrementAsync("leaderboard", playerId, points);
` }],
      qa: [['Why share one ConnectionMultiplexer instead of creating one per request?', 'It is designed to be long-lived and thread-safe, multiplexing many operations over a few connections; creating one per call is slow and exhausts connections.']],
      related: ['cache-aside', 'web-caching', 'memory-caching']
    },
    {
      id: 'migrations-deploy',
      title: 'Deploying database migrations',
      level: 2,
      tags: ['migrations', 'deployment', 'ci/cd'],
      summary: 'How and when migrations run in production matters as much as writing them. Prefer reviewed SQL scripts or migration bundles run as a deployment step over migrating at application startup.',
      points: [
        '`dotnet ef migrations script --idempotent` produces SQL a DBA can review and that is safe to rerun.',
        '`dotnet ef migrations bundle` builds a self-contained executable that applies migrations in CI/CD.',
        '`Database.Migrate()` at startup gives the app account DDL rights and ties every instance\'s startup to the migration. EF Core 9+ takes a lock so instances no longer race, but a failed migration still stops them all.',
        'Make changes backward compatible (expand, migrate data, contract) so old and new app versions can run side by side during a rolling deploy.',
        'Review generated migrations: renames may appear as drop-and-add, which loses data.'
      ],
      code: [{ name: 'Terminal', lang: 'sh', src: c`
# Reviewable, rerunnable SQL
dotnet ef migrations script --idempotent --output artifacts/migrate.sql

# Self-contained migrator for the pipeline
dotnet ef migrations bundle --self-contained -r linux-x64 --output artifacts/efbundle
./artifacts/efbundle --connection "$SHOP_DB"
` }, { name: 'Expand-contract.sql', lang: 'sql', src: c`
-- Release 1 (expand): add the new column, keep the old one
ALTER TABLE Customers ADD Email NVARCHAR(256) NULL;
UPDATE Customers SET Email = EmailAddress WHERE Email IS NULL;

-- Release 2: app reads and writes Email only

-- Release 3 (contract): remove the old column
ALTER TABLE Customers DROP COLUMN EmailAddress;
` }],
      qa: [['What is the expand-contract approach to schema changes?', 'Add new structures first while keeping the old ones, migrate data and switch the code, then remove the old structures in a later release, so every step is backward compatible.']],
      related: ['efcore-basics', 'github-actions']
    },
    {
      id: 'nosql',
      title: 'NoSQL with .NET',
      level: 2,
      tags: ['mongodb', 'cosmos db', 'document database'],
      summary: 'Document databases store JSON-like documents and scale horizontally. .NET has first-class drivers for MongoDB and Azure Cosmos DB, and EF Core providers for both.',
      points: [
        'Model around access patterns: embed data you read together, reference data that changes independently.',
        'Choose the partition key carefully in Cosmos DB; it decides scalability and cost.',
        'The MongoDB C# driver supports LINQ, typed filters and change streams.',
        'Transactions and joins are limited compared with relational databases; design aggregates to fit in one document.'
      ],
      code: [{ src: c`
public sealed record Customer(
    [property: BsonId] Guid Id,
    string Name,
    string Email,
    List<Address> Addresses);

var client = new MongoClient(connectionString);
var customers = client.GetDatabase("shop").GetCollection<Customer>("customers");

await customers.Indexes.CreateOneAsync(new CreateIndexModel<Customer>(
    Builders<Customer>.IndexKeys.Ascending(c => c.Email), new CreateIndexOptions { Unique = true }));

await customers.InsertOneAsync(new Customer(Guid.NewGuid(), "Ana", "ana@example.com", []), cancellationToken: ct);

var inHanoi = await customers.AsQueryable()
    .Where(c => c.Addresses.Any(a => a.City == "Hanoi"))
    .ToListAsync(ct);

await customers.UpdateOneAsync(
    c => c.Email == "ana@example.com",
    Builders<Customer>.Update.Push(c => c.Addresses, new Address("1 Trang Tien", "Hanoi")),
    cancellationToken: ct);
` }],
      qa: [['What should drive document design in a NoSQL database?', 'The application access patterns: embed data that is read and written together, and reference data that grows unbounded or changes independently.']],
      related: ['ddd-aggregates', 'cqrs']
    }
  ]
});
