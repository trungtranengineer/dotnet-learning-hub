DN.deepDive({
  'ado-net': {
    details: [
      "ADO.NET is the foundation of all data access in .NET. EF Core, Dapper and every other library ultimately use its abstractions: `DbConnection` opens a session with the database, `DbCommand` holds SQL and parameters, `DbDataReader` streams result rows, and `DbTransaction` groups commands. Each database has a **provider** package implementing these classes.",
      "### Working directly with ADO.NET",
      "Using ADO.NET directly gives you full control and the least overhead: you write the SQL, add parameters, execute, and read columns by ordinal or name. It is verbose for everyday CRUD, which is why most applications use an ORM or a micro-ORM, but it is still the right tool for bulk operations, provider-specific features (PostgreSQL `COPY`, SQL Server table-valued parameters) and the very hottest paths.",
      "### Parameters prevent SQL injection",
      "Never build SQL by concatenating or interpolating user input into the command text. A value like `x' OR '1'='1` changes the meaning of the query and can expose or destroy data. Parameters send values separately from the SQL text, so the database always treats them as data. They also let the database reuse cached query plans.",
      "### Connection pooling",
      "Opening a physical database connection involves a network handshake, TLS and authentication, which is slow. Providers keep a **pool** of open connections per connection string: `Open` borrows one and `Dispose` returns it. The right pattern is to open as late and close as early as possible, always with `using`, rather than holding connections open. A leaked connection (never disposed) eventually exhausts the pool, and requests start timing out. `DbDataSource` (.NET 7+) represents a configured database and pool in one object that you register in DI and use to create connections and commands."
    ],
    examples: [
      c`
// The same ADO.NET shape, with a different provider package per database
await using var sqlServer = new SqlConnection("Server=db;Database=Shop;Integrated Security=true");  // Microsoft.Data.SqlClient
await using var postgres  = new NpgsqlConnection("Host=db;Database=shop;Username=app");              // Npgsql
await using var mysql     = new MySqlConnection("Server=db;Database=shop;User ID=app");               // MySqlConnector
await using var sqlite    = new SqliteConnection("Data Source=shop.db");                              // Microsoft.Data.Sqlite

// They all derive from DbConnection, so provider-agnostic helpers are possible
static async Task<long> CountOrdersAsync(DbConnection connection, CancellationToken ct)
{
    await connection.OpenAsync(ct);
    await using var cmd = connection.CreateCommand();
    cmd.CommandText = "SELECT COUNT(*) FROM orders";
    return Convert.ToInt64(await cmd.ExecuteScalarAsync(ct));
}
`,
      c`
// SQL injection: email = "x' OR '1'='1" returns every customer in the table
var unsafeCmd = new NpgsqlCommand($"SELECT id, name FROM customers WHERE email = '{email}'", conn);

// Parameterised: the value travels separately and can never change the query
await using var cmd = new NpgsqlCommand("SELECT id, name FROM customers WHERE email = @email", conn);
cmd.Parameters.AddWithValue("email", email);

await using var reader = await cmd.ExecuteReaderAsync(ct);
while (await reader.ReadAsync(ct))
    Console.WriteLine($"{reader.GetInt32(0)}: {reader.GetString(1)}");
`,
      c`
public async Task<decimal> GetBalanceAsync(int customerId, CancellationToken ct)
{
    await using var conn = new SqlConnection(_connectionString);
    await conn.OpenAsync(ct);                  // borrows a pooled connection: fast

    await using var cmd = new SqlCommand("SELECT Balance FROM Accounts WHERE CustomerId = @id", conn);
    cmd.Parameters.Add("@id", SqlDbType.Int).Value = customerId;
    return (decimal)(await cmd.ExecuteScalarAsync(ct))!;
}   // disposed here: the connection goes back to the pool for the next request

// Forget to dispose, and under load you eventually get:
// "Timeout expired. The timeout period elapsed prior to obtaining a connection from the pool."
`,
      c`
// Package Npgsql.DependencyInjection: one data source (and pool) registered in DI
builder.Services.AddNpgsqlDataSource(builder.Configuration.GetConnectionString("Shop")!);

public sealed class StockReader(NpgsqlDataSource db)
{
    public async Task<int> OnHandAsync(string sku, CancellationToken ct)
    {
        // The command opens and returns a pooled connection by itself
        await using var cmd = db.CreateCommand("SELECT on_hand FROM stock WHERE sku = $1");
        cmd.Parameters.AddWithValue(sku);                    // positional parameter $1
        return (int)(await cmd.ExecuteScalarAsync(ct))!;
    }
}
`
    ]
  },

  'efcore-basics': {
    details: [
      "Entity Framework Core is Microsoft's object-relational mapper (ORM). You work with C# classes and LINQ; EF Core translates queries to SQL, materialises results into objects, tracks changes you make to them, and writes those changes back with `SaveChanges`. It supports SQL Server, PostgreSQL, SQLite, MySQL, Oracle, Cosmos DB and more through providers.",
      "### DbContext",
      "A `DbContext` represents a session with the database and a **unit of work**. Its `DbSet<T>` properties are entry points for querying and adding entities. Entities returned by tracking queries are watched by the change tracker; when you call `SaveChangesAsync`, EF compares their current values with the snapshot taken when they were loaded and issues the necessary `INSERT`, `UPDATE` and `DELETE` statements in a single transaction. A context is lightweight, not thread-safe, and meant to be short-lived: one per request or per unit of work.",
      "### The model",
      "EF builds a model of your entities from **conventions** (a property named `Id` is the key, a property named `CustomerId` plus a `Customer` navigation forms a relationship), data annotations, and the Fluent API in `OnModelCreating`. The model drives SQL generation, migrations and materialisation, so understanding what EF inferred, for example with `dbContext.Model.ToDebugString()`, avoids surprises.",
      "### Migrations",
      "Migrations evolve the database schema alongside the model. `dotnet ef migrations add` compares the current model with a snapshot and generates C# code describing the changes; `dotnet ef database update` (or a script or bundle in production) applies them and records them in the `__EFMigrationsHistory` table. Commit migrations to source control and review them like any other code."
    ],
    examples: [
      c`
var customer = await db.Customers.SingleAsync(c => c.Email == email, ct);
customer.LoyaltyPoints += 59;                                   // tracked change
db.Orders.Add(new Order { CustomerId = customer.Id, Total = 59.90m });   // new entity

await db.SaveChangesAsync(ct);
// One transaction:
//   UPDATE customers SET loyalty_points = @p0 WHERE id = @p1;
//   INSERT INTO orders (customer_id, total) VALUES (@p2, @p3) RETURNING id;

public sealed class ShopDb(DbContextOptions<ShopDb> options) : DbContext(options)
{
    public DbSet<Customer> Customers => Set<Customer>();
    public DbSet<Order> Orders => Set<Order>();
}
`,
      c`
builder.Services.AddDbContext<ShopDb>(o => o
    .UseNpgsql(builder.Configuration.GetConnectionString("Shop"),
        npgsql => npgsql.EnableRetryOnFailure())       // retry transient network failures
    .UseSnakeCaseNamingConvention());                   // EFCore.NamingConventions: OrderLines -> order_lines

// Scoped by default: one ShopDb per HTTP request, disposed when the request ends.
// A DbContext is not thread-safe: never use one instance from parallel tasks.
`,
      { lang: 'sh', src: c`
dotnet ef migrations add AddOrderTrackingNumber \
  --project src/Shop.Infrastructure --startup-project src/Shop.Api
# Creates Migrations/20261208101500_AddOrderTrackingNumber.cs with Up() and Down()

dotnet ef database update \
  --project src/Shop.Infrastructure --startup-project src/Shop.Api
# Applying migration '20261208101500_AddOrderTrackingNumber'.

dotnet ef migrations remove   # undo the latest migration if it was never applied anywhere
` },
      c`
public class Order
{
    public int Id { get; set; }                       // convention: primary key
    public int CustomerId { get; set; }               // convention: foreign key...
    public Customer Customer { get; set; } = null!;   // ...for this relationship
    public List<OrderLine> Lines { get; } = [];       // convention: one-to-many
    public string Reference { get; set; } = "";
}

// Things conventions cannot guess go in the Fluent API
protected override void OnModelCreating(ModelBuilder model)
{
    model.Entity<Order>(o =>
    {
        o.HasIndex(x => x.Reference).IsUnique();
        o.Property(x => x.Reference).HasMaxLength(20);
        o.HasOne(x => x.Customer).WithMany().OnDelete(DeleteBehavior.Restrict);
    });
}
`,
      { lang: 'sh', src: c`
dotnet tool install --global dotnet-ef        # once per machine
dotnet ef --version

# Or pin the version per repository, so CI uses exactly the same tool
dotnet new tool-manifest
dotnet tool install dotnet-ef --version 10.0.0
dotnet tool restore                           # in CI

# The startup project also needs the design-time package:
dotnet add src/Shop.Api package Microsoft.EntityFrameworkCore.Design
` }
    ]
  },

  'efcore-modeling': {
    details: [
      "Modeling is how you tell EF Core what the database looks like and how it maps to your classes. Good modeling produces a sensible schema (right column types, sizes, indexes and constraints) and lets your domain classes stay clean, with invariants protected and persistence details kept out of the way.",
      "### Where configuration lives",
      "Configuration can be written as attributes on entities or with the Fluent API. Attributes are quick but mix persistence concerns into domain classes and cannot express everything. The common convention is one `IEntityTypeConfiguration<T>` class per entity, discovered with `ApplyConfigurationsFromAssembly`. `ConfigureConventions` sets model-wide defaults, such as a precision for every `decimal` or a maximum length for every `string`.",
      "### Types and sizes",
      "Unconfigured strings become `nvarchar(max)` or `text`, which cannot be indexed efficiently and invite unbounded data. Unconfigured decimals get a provider default precision that may silently truncate values. Set lengths, precision and Unicode-ness deliberately, add indexes for columns you filter on, and use unique indexes to enforce business rules such as one account per email.",
      "### Mapping richer domain types",
      "**Complex types** (EF Core 8+) map value objects such as `Address` or `Money` into columns of the owning table without giving them an identity. **Owned types** are similar and also support JSON columns. **Value converters** translate types the database does not understand, such as strongly typed ids, enums stored as strings, or `DateOnly` on older providers. EF Core can use private setters, private constructors and backing fields, so entities can expose read-only collections and enforce invariants through methods while EF still loads and saves them."
    ],
    examples: [
      c`
public sealed class OrderConfiguration : IEntityTypeConfiguration<Order>
{
    public void Configure(EntityTypeBuilder<Order> b)
    {
        b.ToTable("orders");
        b.HasKey(o => o.Id);
        b.Property(o => o.Reference).HasMaxLength(20).IsRequired();
        b.HasIndex(o => o.Reference).IsUnique();
        b.HasMany(o => o.Lines).WithOne().HasForeignKey("OrderId").OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class ShopDb(DbContextOptions<ShopDb> options) : DbContext(options)
{
    protected override void OnModelCreating(ModelBuilder model) =>
        model.ApplyConfigurationsFromAssembly(typeof(ShopDb).Assembly);   // finds every configuration
}
`,
      c`
public sealed class ProductConfiguration : IEntityTypeConfiguration<Product>
{
    public void Configure(EntityTypeBuilder<Product> b)
    {
        b.Property(p => p.Price).HasPrecision(18, 2);         // otherwise EF warns about truncation
        b.Property(p => p.Name).HasMaxLength(200);             // otherwise nvarchar(max) / text
        b.Property(p => p.Sku).HasMaxLength(32).IsUnicode(false);   // varchar(32)
    }
}

// Or set defaults for the whole model in the DbContext
protected override void ConfigureConventions(ModelConfigurationBuilder c)
{
    c.Properties<decimal>().HavePrecision(18, 2);
    c.Properties<string>().HaveMaxLength(256);
}
`,
      c`
public sealed record Address(string Line1, string City, string Postcode, string Country);

public class Customer
{
    public int Id { get; set; }
    public required Address ShippingAddress { get; set; }
    public required Address BillingAddress { get; set; }
}

modelBuilder.Entity<Customer>(b =>
{
    b.ComplexProperty(c => c.ShippingAddress);   // columns ShippingAddress_Line1, ShippingAddress_City ...
    b.ComplexProperty(c => c.BillingAddress);
});
// No Address table and no key: the value object lives inside the customers row.
`,
      c`
public readonly record struct CustomerId(Guid Value);
public enum OrderStatus { Pending, Paid, Shipped, Cancelled }

modelBuilder.Entity<Order>(b =>
{
    b.Property(o => o.CustomerId)
     .HasConversion(id => id.Value, value => new CustomerId(value));   // uuid column, typed id in C#

    b.Property(o => o.Status)
     .HasConversion<string>()          // stores 'Shipped' rather than 2: readable, safe to reorder
     .HasMaxLength(20);
});
`,
      c`
public class Order
{
    private readonly List<OrderLine> _lines = [];      // EF reads and writes this field

    private Order() { }                                 // used by EF when materialising
    public Order(int customerId) => CustomerId = customerId;

    public int Id { get; private set; }
    public int CustomerId { get; private set; }
    public OrderStatus Status { get; private set; } = OrderStatus.Pending;
    public IReadOnlyList<OrderLine> Lines => _lines;    // callers cannot add lines directly

    public void AddLine(string sku, int quantity, decimal unitPrice)
    {
        if (Status != OrderStatus.Pending)
            throw new InvalidOperationException("Lines can only be added to pending orders");
        _lines.Add(new OrderLine(sku, quantity, unitPrice));
    }
}
`
    ]
  },

  'efcore-relationships': {
    details: [
      "Relationships connect entities: one customer has many orders, an order has many lines, products have many tags and tags have many products. EF Core represents them with **navigation properties** and foreign keys, and it can load related data in several ways. Choosing the loading strategy is one of the biggest factors in EF Core performance.",
      "### Loading strategies",
      "**Eager loading** with `Include` and `ThenInclude` fetches related data in the same query using joins. **Explicit loading** (`Entry(order).Collection(o => o.Lines).LoadAsync()`) fetches it later on demand. **Lazy loading**, via proxies or `ILazyLoader`, runs a query automatically the first time a navigation is accessed; it is convenient but hides database calls inside property getters, which leads straight to the N+1 problem. **Projection** with `Select` shapes exactly the data you need and is usually the best option for read-only endpoints.",
      "### The N+1 problem",
      "Loading a list of N parent rows and then touching a navigation on each one triggers one query for the list plus one query per item. With 500 orders that is 501 round trips, often hidden inside a loop or a serializer. It is easy to miss in development with ten rows and painful in production. Use `Include` or projection, and watch SQL logs during development.",
      "### Cartesian explosion and many-to-many",
      "Including several collections in one query multiplies rows: an order with 50 lines and 20 shipments returns 1,000 joined rows. `AsSplitQuery()` sends one query per collection instead, trading a few extra round trips for far less data; it can be set as the default per context. Many-to-many relationships need no join entity class: EF Core creates and manages the join table, though you can map an explicit join entity when it carries data of its own, such as the date a tag was added."
    ],
    examples: [
      c`
var order = await db.Orders
    .Include(o => o.Customer)
    .Include(o => o.Lines)
        .ThenInclude(l => l.Product)
    .SingleAsync(o => o.Id == orderId, ct);

// One query with joins: everything below needs no further round trips
Console.WriteLine($"{order.Customer.Name}: {order.Lines[0].Product.Name}");
`,
      c`
// Only the columns the 'My orders' page shows: no tracking, no unused columns
var summaries = await db.Orders
    .Where(o => o.CustomerId == customerId)
    .OrderByDescending(o => o.PlacedAt)
    .Select(o => new OrderSummary(
        o.Id,
        o.PlacedAt,
        o.Lines.Count,
        o.Lines.Sum(l => l.Quantity * l.UnitPrice),
        o.Customer.Name))
    .Take(20)
    .ToListAsync(ct);
`,
      c`
// With UseLazyLoadingProxies(), this innocent loop runs 1 + N queries
var todaysOrders = await db.Orders
    .Where(o => o.PlacedAt >= today)
    .ToListAsync(ct);                                    // 1 query

foreach (var o in todaysOrders)
    Console.WriteLine($"{o.Id}: {o.Customer.Name}");     // +1 query per order, inside the getter

// 500 orders = 501 round trips. Fix: .Include(o => o.Customer) or project with Select.
`,
      c`
var decaf = await db.Tags.SingleAsync(t => t.Label == "decaf", ct);
product.Tags.Add(decaf);
await db.SaveChangesAsync(ct);               // INSERT INTO product_tag (products_id, tags_id) ...

var decafProducts = await db.Products
    .Where(p => p.Tags.Any(t => t.Label == "decaf"))
    .ToListAsync(ct);

public class Product
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public List<Tag> Tags { get; } = [];
}

public class Tag
{
    public int Id { get; set; }
    public string Label { get; set; } = "";
    public List<Product> Products { get; } = [];   // EF creates the join table automatically
}
`,
      c`
// Two collection includes multiply rows: 50 lines x 20 shipments = 1,000 joined rows
var heavy = await db.Orders
    .Include(o => o.Lines)
    .Include(o => o.Shipments)
    .Where(o => o.Id == orderId)
    .ToListAsync(ct);

// Split query: three separate queries returning 1 + 50 + 20 rows
var light = await db.Orders
    .Include(o => o.Lines)
    .Include(o => o.Shipments)
    .Where(o => o.Id == orderId)
    .AsSplitQuery()
    .ToListAsync(ct);

// Or make it the default: o.UseNpgsql(cs, x => x.UseQuerySplittingBehavior(QuerySplittingBehavior.SplitQuery))
`
    ]
  },

  'efcore-performance': {
    details: [
      "EF Core is fast enough for the vast majority of applications, but its convenience makes it easy to write code that does far more work than necessary: tracking entities nobody modifies, loading columns nobody reads, fetching rows one at a time, or translating the same query on every call. Most performance problems come from a few repeated patterns, and each has a straightforward fix.",
      "### Read less, track less",
      "Tracking queries take a snapshot of every loaded entity so `SaveChanges` can detect changes, which costs CPU and memory. For read-only queries use `AsNoTracking()` or, better, project with `Select` into DTOs so only the needed columns are fetched. For updates and deletes that do not need the entities in memory, `ExecuteUpdateAsync` and `ExecuteDeleteAsync` (EF Core 7+) issue a single SQL statement for any number of rows.",
      "### Reuse work",
      "`AddDbContextPool` keeps a pool of context instances and resets them between requests, saving allocation and setup. EF caches query translation automatically, but compiled queries (`EF.CompileAsyncQuery`) skip even the cache lookup and expression comparison on extremely hot paths. Paging with `Skip`/`Take` is simple, but deep pages make the database skip many rows; keyset (seek) pagination filters on the last seen key and stays fast at any depth.",
      "### Look at the SQL",
      "The single most effective habit is reading the SQL EF generates: log it in development with `LogTo` or the logging framework, use `ToQueryString()`, and check execution plans for slow queries (missing indexes are common). `EnableSensitiveDataLogging` shows parameter values, so keep it to development. For very large imports, `SaveChanges` batching helps, but bulk-copy APIs (`SqlBulkCopy`, PostgreSQL `COPY`) or libraries like EFCore.BulkExtensions are orders of magnitude faster."
    ],
    examples: [
      c`
// Read-only listing: no change-tracker snapshots, less CPU and memory
var products = await db.Products
    .AsNoTracking()
    .Where(p => p.CategoryId == categoryId && p.IsActive)
    .OrderBy(p => p.Name)
    .ToListAsync(ct);

// A context used only for queries can make it the default:
// options.UseQueryTrackingBehavior(QueryTrackingBehavior.NoTracking)
`,
      c`
// Release every unpaid seat reservation older than 15 minutes in ONE statement
int released = await db.Reservations
    .Where(r => r.Status == ReservationStatus.Held && r.CreatedAt < cutoff)
    .ExecuteUpdateAsync(s => s
        .SetProperty(r => r.Status, ReservationStatus.Released)
        .SetProperty(r => r.ReleasedAt, now), ct);

int purged = await db.AuditEntries
    .Where(a => a.CreatedAt < now.AddYears(-2))
    .ExecuteDeleteAsync(ct);

// These bypass the change tracker and SaveChanges interceptors: nothing is loaded into memory.
`,
      c`
builder.Services.AddDbContextPool<ShopDb>(o => o.UseNpgsql(connectionString), poolSize: 256);

public static class ProductQueries
{
    // Translated once, reused on every call
    public static readonly Func<ShopDb, string, Task<Product?>> BySku =
        EF.CompileAsyncQuery((ShopDb db, string sku) =>
            db.Products.AsNoTracking().FirstOrDefault(p => p.Sku == sku));
}

// var product = await ProductQueries.BySku(db, "BEANS-1KG");
`,
      c`
// Offset paging: page 5,000 makes the database read and discard 100,000 rows
var slowPage = await db.Orders
    .OrderBy(o => o.Id)
    .Skip(100_000).Take(20)
    .ToListAsync(ct);

// Keyset (seek) paging: jumps straight to the right place in the index
var nextPage = await db.Orders
    .Where(o => o.Id > lastSeenId)
    .OrderBy(o => o.Id)
    .Take(20)
    .ToListAsync(ct);
// Send the last Id (or an opaque cursor) back to the client for the following request
`,
      c`
builder.Services.AddDbContext<ShopDb>(o =>
{
    o.UseNpgsql(connectionString);
    if (builder.Environment.IsDevelopment())
    {
        o.LogTo(Console.WriteLine, [DbLoggerCategory.Database.Command.Name], LogLevel.Information);
        o.EnableSensitiveDataLogging();     // shows parameter values: development only
        o.EnableDetailedErrors();
    }
});
// Executed DbCommand (12ms) [Parameters=[@sku='BEANS-1KG'], CommandType='Text', CommandTimeout='30']
// SELECT p.id, p.name, p.price FROM products AS p WHERE p.sku = @sku LIMIT 1
// Paste slow statements into EXPLAIN ANALYZE (PostgreSQL) or the SQL Server plan viewer.
`,
      c`
// SaveChanges batches automatically: 1,000 inserts need only a few round trips
db.Products.AddRange(importedProducts);
await db.SaveChangesAsync(ct);

// Millions of rows: stream them straight into the table
using var bulk = new SqlBulkCopy(connectionString)
{
    DestinationTableName = "dbo.PriceHistory",
    BatchSize = 10_000
};
await bulk.WriteToServerAsync(priceHistoryTable, ct);

// PostgreSQL equivalent: connection.BeginBinaryImportAsync("COPY price_history FROM STDIN (FORMAT BINARY)")
`
    ]
  },

  'efcore-concurrency': {
    details: [
      "Two users edit the same product at the same time; both load stock 10, one sells 3 and saves 7, the other sells 2 and saves 8. The last write wins and one sale silently disappears. This is the **lost update** problem, and it is common in web apps, where data is read in one request and written in another.",
      "### Optimistic concurrency",
      "Locking rows while a user edits a form does not scale and fails when users walk away. Optimistic concurrency assumes conflicts are rare and detects them instead: each row carries a **concurrency token** that changes on every update. EF Core includes the original token value in the `WHERE` clause of `UPDATE` and `DELETE` statements; if another writer changed the row, zero rows are affected and EF throws `DbUpdateConcurrencyException`.",
      "### Tokens per database",
      "On SQL Server, a `rowversion` column (mapped with `[Timestamp]` or `IsRowVersion()`) is updated automatically by the database. On PostgreSQL, the system column `xmin` changes on every update, and Npgsql maps a `uint` property marked as a row version to it with no extra column. Any property can also be a manually managed token with `IsConcurrencyToken()`.",
      "### Resolving conflicts",
      "When a conflict happens, decide based on the business: retry the operation against fresh data (good for counters like stock), merge the changes field by field, or report a conflict to the user and let them decide (good for documents and forms). In HTTP APIs, expose the token as an `ETag` header or a version field; clients send it back with `If-Match` or in the body, and the API returns `412 Precondition Failed` or `409 Conflict` when it no longer matches."
    ],
    examples: [
      c`
public class Product
{
    public int Id { get; set; }
    public string Sku { get; set; } = "";
    public int Stock { get; set; }

    [Timestamp]                                 // SQL Server rowversion, changed on every UPDATE
    public byte[] RowVersion { get; set; } = [];
}

// SaveChanges then generates:
//   UPDATE Products SET Stock = @p0 WHERE Id = @p1 AND RowVersion = @p2
// 0 rows affected  ->  DbUpdateConcurrencyException
`,
      c`
public class Product
{
    public int Id { get; set; }
    public int Stock { get; set; }
    public uint Version { get; set; }       // mapped to PostgreSQL's system column xmin
}

modelBuilder.Entity<Product>()
    .Property(p => p.Version)
    .IsRowVersion();                         // Npgsql maps a uint row version to xmin: no extra column
`,
      c`
// Selling stock: retry against fresh data when someone else got there first
for (int attempt = 1; ; attempt++)
{
    var product = await db.Products.SingleAsync(p => p.Sku == sku, ct);
    if (product.Stock < quantity)
        return Results.Conflict($"Only {product.Stock} left in stock");

    product.Stock -= quantity;
    try
    {
        await db.SaveChangesAsync(ct);
        return Results.NoContent();
    }
    catch (DbUpdateConcurrencyException) when (attempt < 3)
    {
        db.ChangeTracker.Clear();           // drop stale entities, then reload and try again
    }
}
// After the third failure the exception propagates and becomes a 409 in the exception handler
`,
      c`
app.MapGet("/api/products/{id:int}", async (int id, ShopDb db, HttpContext http) =>
{
    var p = await db.Products.FindAsync(id);
    if (p is null) return Results.NotFound();
    http.Response.Headers.ETag = $"\"{Convert.ToBase64String(p.RowVersion)}\"";
    return Results.Ok(p);
});

app.MapPut("/api/products/{id:int}", async (int id, ProductUpdate update, ShopDb db,
    [FromHeader(Name = "If-Match")] string? ifMatch) =>
{
    if (ifMatch is null) return Results.StatusCode(StatusCodes.Status428PreconditionRequired);

    var p = await db.Products.FindAsync(id);
    if (p is null) return Results.NotFound();

    db.Entry(p).Property(x => x.RowVersion).OriginalValue = Convert.FromBase64String(ifMatch.Trim('"'));
    p.Price = update.Price;
    try { await db.SaveChangesAsync(); return Results.NoContent(); }
    catch (DbUpdateConcurrencyException) { return Results.StatusCode(StatusCodes.Status412PreconditionFailed); }
});
`
    ]
  },

  'efcore-advanced': {
    details: [
      "Beyond basic CRUD, EF Core has features that implement cross-cutting concerns once, in the data layer, instead of in every query and command. Used carefully, they remove a lot of repetitive and error-prone code; used carelessly, they hide behaviour that surprises the next developer.",
      "### Global query filters",
      "A query filter is a `Where` clause attached to an entity type in the model and applied to every query against it, including `Include`s. It is the standard way to implement soft delete (`!IsDeleted`) and multi-tenancy (`TenantId == currentTenant`). `IgnoreQueryFilters()` turns filters off for admin or maintenance queries; EF Core 10 adds named filters so you can disable one (say, soft delete) while keeping another (tenant isolation) on.",
      "### Interceptors and shadow properties",
      "Interceptors hook into EF Core operations: `SaveChangesInterceptor` can set audit fields or convert deletes into soft deletes, `DbCommandInterceptor` can inspect or modify SQL, and `DbConnectionInterceptor` can set session context. **Shadow properties** exist in the model and the database but not on the CLR class, which suits technical columns such as `CreatedBy` or `TenantId` that business code should not touch; you access them through `Entry(e).Property(\"Name\")` and `EF.Property<T>(e, \"Name\")` in queries.",
      "### Raw SQL and JSON",
      "When LINQ cannot express a query, `FromSql` runs SQL that returns entities and can still be composed with LINQ; interpolated values become parameters automatically. `SqlQuery<T>` maps results to unmapped types, and `ExecuteSql` runs commands. JSON columns map owned types or (in EF Core 10) complex types into a single JSON column, which suits data that is always read with its owner, and EF can translate LINQ queries into the JSON."
    ],
    examples: [
      c`
public sealed class ShopDb(DbContextOptions<ShopDb> options, ITenantContext tenant) : DbContext(options)
{
    public DbSet<Order> Orders => Set<Order>();

    protected override void OnModelCreating(ModelBuilder model) =>
        model.Entity<Order>()
            .HasQueryFilter("SoftDelete", o => !o.IsDeleted)                 // EF Core 10 named filters
            .HasQueryFilter("Tenant", o => o.TenantId == tenant.TenantId);
}

var visible = await db.Orders.ToListAsync(ct);                                 // both filters apply
var includingDeleted = await db.Orders.IgnoreQueryFilters(["SoftDelete"]).ToListAsync(ct);
// The tenant filter still applies, so one tenant can never see another's orders
`,
      c`
public sealed class AuditInterceptor(ICurrentUser user, TimeProvider time) : SaveChangesInterceptor
{
    public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
        DbContextEventData eventData, InterceptionResult<int> result, CancellationToken ct = default)
    {
        var now = time.GetUtcNow();
        foreach (var entry in eventData.Context!.ChangeTracker.Entries<IAuditable>())
        {
            if (entry.State == EntityState.Added) entry.Entity.CreatedAt = now;
            if (entry.State is EntityState.Added or EntityState.Modified)
            {
                entry.Entity.UpdatedAt = now;
                entry.Entity.UpdatedBy = user.Id;
            }
        }
        return base.SavingChangesAsync(eventData, result, ct);
    }
}

builder.Services.AddScoped<AuditInterceptor>();
builder.Services.AddDbContext<ShopDb>((sp, o) => o
    .UseNpgsql(connectionString)
    .AddInterceptors(sp.GetRequiredService<AuditInterceptor>()));
`,
      c`
// Columns in the table, but not properties on the Order class
modelBuilder.Entity<Order>().Property<string>("CreatedBy").HasMaxLength(100);
modelBuilder.Entity<Order>().Property<DateTimeOffset>("CreatedAt");

// Set them through the change tracker...
db.Entry(order).Property("CreatedBy").CurrentValue = currentUser.Email;

// ...and query them with EF.Property
var mine = await db.Orders
    .Where(o => EF.Property<string>(o, "CreatedBy") == currentUser.Email)
    .ToListAsync(ct);
`,
      c`
// Interpolated values become SQL parameters automatically
string term = "dark roast";
var matches = await db.Products
    .FromSql($"SELECT * FROM products WHERE search_vector @@ plainto_tsquery('english', {term})")
    .Where(p => p.IsActive)                     // composes with LINQ on top of the raw SQL
    .OrderBy(p => p.Name)
    .ToListAsync(ct);

// Results that are not entities
var revenue = await db.Database
    .SqlQuery<DailyRevenue>($"SELECT date_trunc('day', placed_at) AS day, sum(total) AS total FROM orders GROUP BY 1")
    .ToListAsync(ct);

public sealed class DailyRevenue
{
    public DateTime Day { get; set; }
    public decimal Total { get; set; }
}
`,
      c`
modelBuilder.Entity<Order>().OwnsOne(o => o.Shipping, s =>
{
    s.ToJson();                       // one jsonb (PostgreSQL) or nvarchar(max) (SQL Server) column
    s.OwnsMany(x => x.Events);
});

// LINQ is translated into JSON functions in SQL
var delayed = await db.Orders
    .Where(o => o.Shipping.Events.Any(e => e.Status == "Delayed"))
    .ToListAsync(ct);

public class Order
{
    public int Id { get; set; }
    public ShippingDetails Shipping { get; set; } = new();
}

public class ShippingDetails
{
    public string Carrier { get; set; } = "";
    public List<TrackingEvent> Events { get; set; } = [];
}

public class TrackingEvent
{
    public DateTimeOffset At { get; set; }
    public string Status { get; set; } = "";
    public string Location { get; set; } = "";
}
`
    ]
  },

  'dapper': {
    details: [
      "Dapper is a micro-ORM created at Stack Overflow: a set of extension methods on `IDbConnection` that execute SQL you write and map result rows to objects. It adds almost no overhead over raw ADO.NET while removing its boilerplate, so it is popular for read-heavy endpoints, reporting queries, and teams who prefer writing SQL directly.",
      "### What it does",
      "`QueryAsync<T>` maps each row to a `T` by matching column names to properties or constructor parameters. `QuerySingleAsync`, `QueryFirstOrDefaultAsync` and friends return one row, `ExecuteAsync` runs commands and returns affected rows, and `ExecuteScalarAsync` returns a single value. Parameters are passed as anonymous objects or `DynamicParameters`, and lists expand to `IN` clauses automatically. Mapping metadata is cached per query, so repeated calls are fast.",
      "### Richer results",
      "Multi-mapping maps joined rows to object graphs: you tell Dapper where each object's columns start (`splitOn`) and provide a function that wires them together. `QueryMultiple` executes a batch of statements and reads each result set in turn, which avoids extra round trips when a page needs several queries.",
      "### Trade-offs",
      "Dapper has no change tracking, no LINQ translation, no migrations and no relationship management. You write every `INSERT`, `UPDATE` and schema change yourself, which is full control and full responsibility. Many teams combine EF Core for writes, migrations and rich domain logic with Dapper for complex read queries; both can share a connection and transaction. Dapper uses reflection and run-time IL generation by default; Dapper.AOT replaces that with a source generator for Native AOT."
    ],
    examples: [
      c`
await using var conn = new NpgsqlConnection(connectionString);

IEnumerable<Product> products = await conn.QueryAsync<Product>(
    "SELECT id, sku, name, price FROM products WHERE category_id = @CategoryId ORDER BY name",
    new { CategoryId = 7 });

Product? product = await conn.QuerySingleOrDefaultAsync<Product>(
    "SELECT id, sku, name, price FROM products WHERE sku = @Sku",
    new { Sku = "BEANS-1KG" });

int updated = await conn.ExecuteAsync(
    "UPDATE products SET price = round(price * 1.05, 2) WHERE category_id = @CategoryId",
    new { CategoryId = 7 });
`,
      c`
// Every property becomes a real SQL parameter; nothing is concatenated into the SQL
var recent = await conn.QueryAsync<Order>(
    "SELECT * FROM orders WHERE customer_id = @customerId AND placed_at >= @from",
    new { customerId, from = DateTimeOffset.UtcNow.AddDays(-30) });

// Lists expand to IN (@ids1, @ids2, @ids3)
var picked = await conn.QueryAsync<Product>(
    "SELECT * FROM products WHERE id IN @ids", new { ids = new[] { 4, 8, 15 } });

// Explicit types and sizes when they matter
var p = new DynamicParameters();
p.Add("sku", sku, DbType.AnsiString, size: 32);
var stock = await conn.ExecuteScalarAsync<int>("SELECT on_hand FROM stock WHERE sku = @sku", p);
`,
      c`
const string sql = """
    SELECT o.id, o.placed_at, o.total, c.id, c.name, c.email
    FROM orders o JOIN customers c ON c.id = o.customer_id
    WHERE o.placed_at >= @from
    """;

var todaysOrders = await conn.QueryAsync<Order, Customer, Order>(sql,
    (o, c) => { o.Customer = c; return o; },
    new { from = DateTime.UtcNow.Date },
    splitOn: "id");                        // the second "id" column starts the Customer

using var results = await conn.QueryMultipleAsync("""
    SELECT * FROM orders WHERE id = @id;
    SELECT * FROM order_lines WHERE order_id = @id;
    """, new { id = orderId });
var order = await results.ReadSingleAsync<Order>();
order.Lines = (await results.ReadAsync<OrderLine>()).ToList();
`,
      c`
var product = await conn.QuerySingleAsync<Product>(
    "SELECT * FROM products WHERE id = @id", new { id });

product.Price = 21.50m;
// Nothing is saved: there is no change tracker. You write the UPDATE yourself.
await conn.ExecuteAsync(
    "UPDATE products SET price = @Price WHERE id = @Id", product);

// Schema changes are yours too: pair Dapper with DbUp, FluentMigrator or EF Core migrations.
`,
      c`
// Package Dapper.AOT: a source generator replaces Dapper's run-time reflection
// and IL generation with code produced at build time (via interceptors)
[module: DapperAot]

await using var conn = dataSource.CreateConnection();
var cheap = await conn.QueryAsync<Product>(
    "SELECT id, sku, name, price FROM products WHERE price < @max", new { max = 20m });

// Same Dapper API, now compatible with trimming and Native AOT.
// The generated code is visible in the IDE under Dependencies > Analyzers.
`
    ]
  },

  'transactions': {
    details: [
      "A transaction groups several database operations so they succeed or fail together: refunding an order must update the order status, add a refund record and return stock, or do none of these. Databases guarantee the ACID properties for a transaction: atomicity, consistency, isolation and durability.",
      "### Transactions in EF Core",
      "`SaveChangesAsync` already wraps all of its changes in a transaction. When a unit of work spans several `SaveChanges` calls or raw SQL commands, start one explicitly with `Database.BeginTransactionAsync()`, do the work, then `CommitAsync()`. Disposing an uncommitted transaction rolls it back, so `await using` plus an explicit commit is the safe pattern. When EF Core is configured with a retrying execution strategy, the whole transaction must run inside `strategy.ExecuteAsync` so that a transient failure retries the entire unit rather than just its last statement.",
      "### Isolation levels",
      "Isolation controls what concurrent transactions can see of each other. **Read Committed** (the default on SQL Server and PostgreSQL) prevents dirty reads but allows non-repeatable reads. **Repeatable Read** and **Serializable** add stronger guarantees at the cost of blocking or serialization failures that the application must retry. **Snapshot** isolation (SQL Server) and PostgreSQL's MVCC let readers see a consistent snapshot without blocking writers. Choose the weakest level that keeps the business rule correct, and keep transactions short.",
      "### Ambient and cross-service transactions",
      "`TransactionScope` creates an ambient transaction that enlists any connection opened inside it. It needs `TransactionScopeAsyncFlowOption.Enabled` to flow across `await`, and using two connections can escalate to a distributed transaction, which modern .NET supports only on Windows and many cloud databases do not support at all. No transaction can span a database and a message broker or two microservices; for those boundaries use the transactional outbox for reliable messaging and sagas for multi-step business processes."
    ],
    examples: [
      c`
await using var tx = await db.Database.BeginTransactionAsync(ct);

var order = await db.Orders.SingleAsync(o => o.Id == orderId, ct);
order.Status = OrderStatus.Refunded;
db.Refunds.Add(new Refund(order.Id, order.Total));
await db.SaveChangesAsync(ct);

await db.Database.ExecuteSqlAsync(
    $"UPDATE stock SET on_hand = on_hand + {quantity} WHERE sku = {sku}", ct);

await tx.CommitAsync(ct);
// If anything throws before CommitAsync, disposing tx rolls back everything above
`,
      c`
// With EnableRetryOnFailure, run the WHOLE transaction inside the execution strategy
var strategy = db.Database.CreateExecutionStrategy();

await strategy.ExecuteAsync(async () =>
{
    db.ChangeTracker.Clear();                         // start each attempt from a clean state
    await using var tx = await db.Database.BeginTransactionAsync(ct);

    var order = await db.Orders.SingleAsync(o => o.Id == orderId, ct);
    order.Status = OrderStatus.Paid;
    db.Payments.Add(new Payment(order.Id, order.Total, paymentReference));
    await db.SaveChangesAsync(ct);

    await tx.CommitAsync(ct);
});
// Without the strategy wrapper: InvalidOperationException: The configured execution strategy
// 'NpgsqlRetryingExecutionStrategy' does not support user-initiated transactions.
`,
      c`
using System.Data;

// Selling the last seat: Serializable stops two buyers from both seeing it as free
await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);

var seat = await db.Seats.SingleAsync(s => s.Id == seatId, ct);
if (seat.IsSold) return Results.Conflict("This seat has just been sold");

seat.IsSold = true;
seat.SoldTo = customerId;
await db.SaveChangesAsync(ct);
await tx.CommitAsync(ct);
// Under contention the database may abort one transaction (serialization failure): retry it.
`,
      c`
using System.Transactions;

using var scope = new TransactionScope(
    TransactionScopeOption.Required,
    new TransactionOptions
    {
        IsolationLevel = System.Transactions.IsolationLevel.ReadCommitted,
        Timeout = TimeSpan.FromSeconds(30)
    },
    TransactionScopeAsyncFlowOption.Enabled);   // without it, the scope is lost after the first await

await orders.MarkPaidAsync(orderId, ct);          // EF Core...
await ledger.RecordAsync(orderId, amount, ct);    // ...and a Dapper call on the same database
scope.Complete();
// Two different connections in one scope can escalate to a distributed transaction,
// supported in modern .NET only on Windows, and by many cloud databases not at all.
`,
      c`
// Wrong: no transaction covers both the database and the message broker
await db.SaveChangesAsync(ct);
await bus.PublishAsync(new OrderPlaced(order.Id), ct);   // if this fails, nobody hears about the order

// Transactional outbox: store the message in the SAME transaction as the data...
db.Orders.Add(order);
db.OutboxMessages.Add(OutboxMessage.Create(new OrderPlaced(order.Id)));
await db.SaveChangesAsync(ct);                            // both rows, or neither

// ...and a background publisher sends pending outbox rows to the broker, retrying until it succeeds.
`
    ]
  },

  'redis-cache': {
    details: [
      "Redis is an in-memory data store used as a distributed cache, session store, rate-limit counter, leaderboard, lock service and lightweight message bus. Because every instance of your application talks to the same Redis server, cached data is shared across instances and survives individual app restarts, unlike an in-process memory cache.",
      "### IDistributedCache",
      "`AddStackExchangeRedisCache` registers Redis behind `IDistributedCache`, a simple abstraction for storing byte arrays (or strings) with expiration. Code written against `IDistributedCache` can switch to SQL Server, Cosmos DB or an in-memory implementation for tests. Serialise values yourself (System.Text.Json works well) and always set an expiration; for most new code `HybridCache` builds on top of it with an in-process layer and stampede protection.",
      "### Beyond key-value",
      "The StackExchange.Redis client exposes Redis's full feature set: hashes for objects, sorted sets for rankings and time-ordered data, atomic increments for counters and sequence numbers, sets for unique membership, pub/sub for notifications, streams for event logs, and Lua scripts for atomic multi-step operations. `ConnectionMultiplexer` is designed to be created once and shared for the life of the app; it multiplexes all commands over a few connections and reconnects automatically.",
      "### Design for failure",
      "A cache should make the app faster, not make it fragile. If Redis is unavailable, fall back to the source of truth, log a warning and keep serving, possibly more slowly. Set short connect and command timeouts so a dead cache fails fast. Think about keys (namespaced, versioned), size (do not cache huge blobs), and invalidation when data changes. Redis-protocol-compatible servers such as Valkey (a community fork) and Microsoft's Garnet work with the same client."
    ],
    examples: [
      c`
builder.Services.AddStackExchangeRedisCache(o =>
{
    o.Configuration = builder.Configuration.GetConnectionString("Redis");   // "redis:6379,abortConnect=false"
    o.InstanceName = "shop:";                                                 // prefix for every key
});

public sealed class CartStore(IDistributedCache cache)
{
    public async Task<Cart?> GetAsync(string cartId, CancellationToken ct)
    {
        byte[]? bytes = await cache.GetAsync($"cart:{cartId}", ct);
        return bytes is null ? null : JsonSerializer.Deserialize<Cart>(bytes);
    }
}
`,
      c`
await cache.SetAsync($"cart:{cart.Id}", JsonSerializer.SerializeToUtf8Bytes(cart),
    new DistributedCacheEntryOptions
    {
        SlidingExpiration = TimeSpan.FromDays(7),                 // renewed on each access
        AbsoluteExpirationRelativeToNow = TimeSpan.FromDays(30)   // but never kept longer than this
    }, ct);

// Without an expiry, abandoned carts stay in Redis forever and memory only grows.
`,
      c`
using StackExchange.Redis;

builder.Services.AddSingleton<IConnectionMultiplexer>(_ =>
    ConnectionMultiplexer.Connect(builder.Configuration.GetConnectionString("Redis")!));   // one per app

public sealed class SalesStats(IConnectionMultiplexer redis)
{
    private readonly IDatabase _db = redis.GetDatabase();

    public Task RecordSaleAsync(string sku, int units) =>
        _db.SortedSetIncrementAsync("bestsellers:2026-12", sku, units);        // atomic

    public async Task<string[]> TopSellersAsync(int count) =>
        (await _db.SortedSetRangeByRankAsync("bestsellers:2026-12", 0, count - 1,
            StackExchange.Redis.Order.Descending))
        .Select(v => v.ToString()).ToArray();

    public Task<long> NextInvoiceNumberAsync() => _db.StringIncrementAsync("seq:invoices");   // atomic
}
`,
      c`
public async Task<ProductDto?> GetProductAsync(int id, CancellationToken ct)
{
    try
    {
        string? cached = await _cache.GetStringAsync($"product:{id}", ct);
        if (cached is not null) return JsonSerializer.Deserialize<ProductDto>(cached);
    }
    catch (Exception ex) when (ex is RedisConnectionException or RedisTimeoutException)
    {
        _logger.LogWarning(ex, "Redis unavailable; reading product {Id} from the database", id);
    }

    return await _db.Products
        .Where(p => p.Id == id)
        .Select(p => new ProductDto(p.Id, p.Name, p.Price))
        .FirstOrDefaultAsync(ct);
}
// Also set short timeouts (connectTimeout, syncTimeout) so a dead cache fails fast.
`,
      { name: 'docker-compose.yml', lang: 'yaml', src: c`
# Any Redis-protocol server works with the same .NET client and configuration
services:
  cache:
    image: valkey/valkey:8          # or: ghcr.io/microsoft/garnet, or redis:7
    ports:
      - "6379:6379"
  api:
    build: .
    environment:
      ConnectionStrings__Redis: "cache:6379,abortConnect=false"
    depends_on:
      - cache
` }
    ]
  },

  'migrations-deploy': {
    details: [
      "Creating migrations on a laptop is easy; applying them safely to production databases, with real data and live traffic, is where the risk is. A deployment strategy for schema changes should be reviewable, repeatable, compatible with running application versions and controlled by the release pipeline rather than by whichever instance happens to start first.",
      "### Scripts and bundles",
      "`dotnet ef migrations script --idempotent` generates a SQL script that checks the `__EFMigrationsHistory` table before each migration, so it can be reviewed by a DBA and safely run against databases at different versions. `dotnet ef migrations bundle` produces a self-contained executable that applies pending migrations given a connection string, ideal for CI/CD pipelines and Kubernetes jobs because it needs no SDK or source code on the target.",
      "### Why not migrate at startup",
      "Calling `Database.Migrate()` in `Program.cs` is convenient in development. In production it means the application's runtime account needs permission to alter the schema, every instance's startup depends on the migration succeeding, and a long migration delays startup and health checks. EF Core 9 and later take a lock so concurrent instances no longer race, but running migrations as a separate, observable pipeline step with a dedicated database account is still the safer default.",
      "### Zero-downtime schema changes",
      "During a rolling deployment, the old and new versions of the app run against the same database at the same time, so each schema change must work with both. The **expand and contract** approach does this: first add new structures (nullable columns, new tables) alongside the old ones, deploy code that writes both, backfill data in batches, switch reads to the new structure, and only in a later release remove the old one. Always read generated migrations: a renamed property can appear as a dropped column plus a new column, which silently deletes data."
    ],
    examples: [
      { lang: 'sh', src: c`
dotnet ef migrations script --idempotent --output artifacts/migrate.sql \
  --project src/Shop.Infrastructure --startup-project src/Shop.Api

# Each migration is guarded by a check against the history table, for example:
#   IF NOT EXISTS (SELECT * FROM [__EFMigrationsHistory]
#                  WHERE [MigrationId] = N'20261208101500_AddTrackingNumber')
#   BEGIN ... END
# A DBA can review artifacts/migrate.sql, and running it twice is harmless.
` },
      { lang: 'sh', src: c`
dotnet ef migrations bundle --self-contained -r linux-x64 --output artifacts/efbundle \
  --project src/Shop.Infrastructure --startup-project src/Shop.Api

# In the release pipeline, before the new application version rolls out:
./artifacts/efbundle --connection "$SHOP_DB_MIGRATOR_CONNECTION"
# Uses a dedicated migrator account; the app's own account needs no DDL rights.
` },
      c`
// Convenient in development, risky in production:
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<ShopDb>();
    db.Database.Migrate();
}
// - the runtime account needs CREATE/ALTER rights on the schema
// - every instance's startup now depends on the migration (EF Core 9+ locks, so they wait in turn)
// - a slow or failing migration delays or breaks every pod's readiness
// Prefer a pipeline step (bundle or script) or a one-off Kubernetes Job.
`,
      { lang: 'sql', src: c`
-- Renaming customers.phone to customers.phone_number with zero downtime

-- Release 1 (expand): add the new column. App v1 writes phone; v2 writes both.
ALTER TABLE customers ADD COLUMN phone_number varchar(32) NULL;

-- Backfill in small batches so locks stay short (repeat until 0 rows are updated)
UPDATE customers SET phone_number = phone
WHERE id IN (SELECT id FROM customers WHERE phone_number IS NULL AND phone IS NOT NULL LIMIT 5000);

-- Release 2: the app reads phone_number only.

-- Release 3 (contract): nothing uses the old column any more.
ALTER TABLE customers DROP COLUMN phone;
` },
      c`
// You renamed Customer.Phone to Customer.PhoneNumber. A generated migration may contain:
migrationBuilder.DropColumn(name: "Phone", table: "Customers");            // the data is gone
migrationBuilder.AddColumn<string>(name: "PhoneNumber", table: "Customers", nullable: true);

// Fix it by hand before committing:
migrationBuilder.RenameColumn(name: "Phone", table: "Customers", newName: "PhoneNumber");

// EF Core often detects renames and asks you, but always read Up() and Down().
`
    ]
  },

  'nosql': {
    details: [
      "NoSQL databases trade some relational features (joins, cross-row transactions, a fixed schema) for flexible data models, horizontal scale and predictable performance at very large sizes. Common families are document stores (MongoDB, Azure Cosmos DB, Couchbase), key-value stores (Redis, DynamoDB), wide-column stores (Cassandra) and graph databases (Neo4j). .NET has mature clients for all of them.",
      "### Design around access patterns",
      "Relational design normalises data and lets queries join it back together. Document design starts from the questions the application asks: data that is read and written together is **embedded** in one document (an order with its lines and shipping address), while data that changes independently or is shared widely is **referenced** by id (the product catalog). Denormalising, for example copying the product name into the order line, is normal and often reflects business reality: an invoice should show the name as it was at purchase time.",
      "### Partitioning",
      "Distributed document databases spread data across partitions by a **partition key**. In Cosmos DB the key determines which queries are cheap single-partition operations, how evenly storage and throughput are distributed, and the scope of transactions. A good key has many distinct values, spreads load evenly and matches the most common query filter, such as `customerId` or `tenantId`. A poor key, such as a status with three values, creates hot partitions that limit scale.",
      "### Consistency and transactions",
      "Joins are limited or absent, and multi-document transactions are either unsupported, restricted (Cosmos DB within one partition) or more expensive than single-document writes (MongoDB). Design aggregates so that one business operation updates one document, which makes atomicity free. Many systems use a relational database for core transactional data and a document or search store for read models, catalogs or event data, picking each tool for what it does best."
    ],
    examples: [
      c`
// Read together -> embed. Changes independently -> reference by id.
public sealed record OrderDocument(
    string Id,
    string CustomerId,                  // reference: customers change on their own
    DateTimeOffset PlacedAt,
    string Status,
    Address ShippingAddress,            // embedded copy, as it was when the order was placed
    List<OrderLineDoc> Lines,           // embedded: always displayed with the order
    decimal Total);

public sealed record OrderLineDoc(
    string ProductId,                   // reference to the catalog
    string NameAtPurchase,              // denormalised on purpose: invoices show the old name
    int Quantity,
    decimal UnitPrice);

public sealed record Address(string Line1, string City, string Postcode, string Country);
// One read returns everything the order page needs; renaming a product never rewrites old orders.
`,
      c`
// Cosmos DB: /customerId as partition key, so "my orders" stays inside one partition
Container orders = await database.CreateContainerIfNotExistsAsync(
    new ContainerProperties(id: "orders", partitionKeyPath: "/customerId"), throughput: 1000);

// Point read: id + partition key, the cheapest operation (about 1 RU)
var order = await orders.ReadItemAsync<OrderDocument>("ord_1042", new PartitionKey("cus_381"));

var query = orders.GetItemQueryIterator<OrderDocument>(
    new QueryDefinition("SELECT * FROM o WHERE o.customerId = @c ORDER BY o.placedAt DESC")
        .WithParameter("@c", "cus_381"),
    requestOptions: new QueryRequestOptions { PartitionKey = new PartitionKey("cus_381") });

// A key like /status ("Paid", "Shipped") would create a few huge, hot partitions instead.
`,
      c`
var orders = mongoClient.GetDatabase("shop").GetCollection<OrderDocument>("orders");

// LINQ
var recent = await orders.AsQueryable()
    .Where(o => o.CustomerId == "cus_381" && o.PlacedAt >= since)
    .OrderByDescending(o => o.PlacedAt)
    .Take(10)
    .ToListAsync(ct);

// Typed filter and update builders
await orders.UpdateOneAsync(
    Builders<OrderDocument>.Filter.Eq(o => o.Id, "ord_1042"),
    Builders<OrderDocument>.Update.Set(o => o.Status, "Shipped"),
    cancellationToken: ct);

// Change streams: react to inserts and updates as they happen
using var changes = await orders.WatchAsync(cancellationToken: ct);
await changes.ForEachAsync(c => Console.WriteLine($"{c.OperationType}: {c.DocumentKey}"), ct);
`,
      c`
// One business operation touches one document, so it is atomic without a transaction.
// The status check lives in the filter: if the order is no longer a draft, nothing changes.
var result = await orders.UpdateOneAsync(
    o => o.Id == orderId && o.Status == "Draft",
    Builders<OrderDocument>.Update
        .Push(o => o.Lines, newLine)
        .Inc(o => o.Total, newLine.Quantity * newLine.UnitPrice),
    cancellationToken: ct);

if (result.ModifiedCount == 0)
    return Results.Conflict("The order can no longer be changed");

// Multi-document transactions exist (MongoDB replica sets, Cosmos DB within one partition)
// but cost more; needing them often means the documents are split along the wrong lines.
`
    ]
  }
});
