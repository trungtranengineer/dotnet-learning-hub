DN.track({
  id: 'enterprise',
  title: 'Enterprise Patterns',
  ns: 'Design.Enterprise',
  stage: 'Architecture',
  patterns: true,
  blurb: 'Patterns from enterprise application architecture that every .NET codebase meets: Repository, Unit of Work, Specification, Dependency Injection, Result, Null Object, pipelines, DTOs, identity maps, strongly typed IDs and feature flags.',
  topics: [
    {
      id: 'repository',
      title: 'Repository',
      level: 2,
      tags: ['repository', 'persistence', 'ddd'],
      summary: 'Mediate between the domain and data mapping layers using a collection-like interface for accessing domain objects. Callers ask for aggregates by intent (`GetByIdAsync`, `FindOverdue`) without knowing about SQL or EF Core.',
      points: [
        'One repository per aggregate root, not per table.',
        'Expose intention-revealing methods, not `IQueryable<T>`, if you want to keep persistence details out of callers.',
        '`DbSet<T>` is already a repository and `DbContext` a unit of work. A generic `IRepository<T>` wrapper over EF Core often adds little.',
        'Repositories pay off when the domain must be independent of EF Core, for testing with fakes, or when several data sources sit behind one interface.',
        'Read models (queries for screens) can bypass repositories and project directly (see CQRS).'
      ],
      use: ['You want the domain and application layers independent of the persistence technology.', 'Aggregates need consistent loading rules (always include lines with an order).'],
      avoid: ['A thin generic wrapper that only forwards to `DbSet<T>`; use the DbContext directly.'],
      code: [{ src: c`
// Application/Domain layer: owns the abstraction
public interface IOrderRepository
{
    Task<Order?> GetAsync(OrderId id, CancellationToken ct);
    Task<IReadOnlyList<Order>> GetUnpaidOlderThanAsync(DateTimeOffset cutoff, CancellationToken ct);
    void Add(Order order);
}

// Infrastructure layer: EF Core implementation
public sealed class EfOrderRepository(ShopDb db) : IOrderRepository
{
    public Task<Order?> GetAsync(OrderId id, CancellationToken ct) =>
        db.Orders.Include(o => o.Lines).SingleOrDefaultAsync(o => o.Id == id, ct);

    public async Task<IReadOnlyList<Order>> GetUnpaidOlderThanAsync(DateTimeOffset cutoff, CancellationToken ct) =>
        await db.Orders.Where(o => o.Status == OrderStatus.Pending && o.CreatedAt < cutoff).ToListAsync(ct);

    public void Add(Order order) => db.Orders.Add(order);
}

// Use case
public sealed class CancelStaleOrders(IOrderRepository orders, IUnitOfWork uow, TimeProvider time)
{
    public async Task<int> RunAsync(CancellationToken ct)
    {
        var stale = await orders.GetUnpaidOlderThanAsync(time.GetUtcNow().AddDays(-3), ct);
        foreach (var order in stale) order.Cancel("Payment not received");
        await uow.SaveChangesAsync(ct);
        return stale.Count;
    }
}
` }],
      real: 'EF Core `DbSet<TEntity>` is itself a repository implementation; Ardalis.Specification and many Clean Architecture templates ship repository abstractions on top of it.',
      qa: [['Why is a generic IRepository<T> over EF Core often criticised?', 'DbSet<T> already behaves like a repository and DbContext like a unit of work; a thin generic wrapper adds indirection, hides useful EF features and rarely isolates anything meaningful.']],
      related: ['unit-of-work', 'specification', 'ddd-aggregates', 'efcore-basics']
    },
    {
      id: 'unit-of-work',
      title: 'Unit of Work',
      level: 2,
      tags: ['unit of work', 'transactions', 'persistence'],
      summary: 'Maintain a list of objects affected by a business transaction and coordinate writing out all the changes together, so either everything is saved or nothing is.',
      points: [
        'EF Core\'s `DbContext` is a unit of work: it tracks changes and `SaveChangesAsync` commits them in one transaction.',
        'Expose a small `IUnitOfWork` (just `SaveChangesAsync`) to the application layer if you hide the DbContext.',
        'One unit of work per request or per use case; scoped lifetime in DI.',
        'Domain events can be dispatched as part of the commit, and an outbox table makes publishing atomic with it.'
      ],
      use: ['Several aggregates or repositories change in one business operation and must commit atomically.'],
      avoid: ['Wrapping DbContext in your own change-tracking layer; reuse what EF Core provides.'],
      code: [{ src: c`
public interface IUnitOfWork
{
    Task<int> SaveChangesAsync(CancellationToken ct = default);
}

public sealed class ShopDb(DbContextOptions<ShopDb> options, IDomainEventDispatcher events)
    : DbContext(options), IUnitOfWork
{
    public DbSet<Order> Orders => Set<Order>();
    public DbSet<Customer> Customers => Set<Customer>();

    public override async Task<int> SaveChangesAsync(CancellationToken ct = default)
    {
        var domainEvents = ChangeTracker.Entries<IHasDomainEvents>()
            .SelectMany(e => e.Entity.PullDomainEvents()).ToList();

        int written = await base.SaveChangesAsync(ct);   // one transaction
        await events.DispatchAsync(domainEvents, ct);    // after commit
        return written;
    }
}

builder.Services.AddDbContext<ShopDb>(o => o.UseNpgsql(conn));
builder.Services.AddScoped<IUnitOfWork>(sp => sp.GetRequiredService<ShopDb>());
` }],
      real: 'EF Core `DbContext` and its change tracker; NHibernate `ISession`; `TransactionScope` as an ambient unit of work.',
      qa: [['Which EF Core type already implements the Unit of Work pattern?', 'DbContext: it tracks changes to entities and SaveChanges commits them together in one transaction.']],
      related: ['repository', 'transactions', 'domain-events', 'outbox']
    },
    {
      id: 'specification',
      title: 'Specification',
      level: 3,
      tags: ['specification', 'queries', 'ddd', 'expressions'],
      summary: 'Encapsulate a business rule or query criterion as an object that can be combined (`And`, `Or`, `Not`), reused, tested, and translated to SQL through expression trees.',
      points: [
        'A specification answers "does this object satisfy the rule?" in memory and can also produce an `Expression<Func<T, bool>>` for queries.',
        'Names business concepts: `OverdueInvoice`, `EligibleForFreeShipping`.',
        'Combining expressions needs care so EF Core can translate them (parameter rebinding).',
        'The Ardalis.Specification library adds includes, ordering and paging to specifications.',
        'Avoid turning every `Where` into a class; use it for rules that are reused or business-significant.'
      ],
      use: ['The same criteria appear in queries, validation and in-memory checks.', 'Business rules should be named and testable on their own.'],
      avoid: ['A one-off filter used in a single query.'],
      code: [{ src: c`
public abstract class Specification<T>
{
    public abstract Expression<Func<T, bool>> ToExpression();
    public bool IsSatisfiedBy(T candidate) => ToExpression().Compile()(candidate);

    public Specification<T> And(Specification<T> other) => new AndSpecification<T>(this, other);
}

public sealed class AndSpecification<T>(Specification<T> left, Specification<T> right) : Specification<T>
{
    public override Expression<Func<T, bool>> ToExpression()
    {
        var l = left.ToExpression();
        var r = right.ToExpression();
        var param = Expression.Parameter(typeof(T), "x");
        var body = Expression.AndAlso(
            new ReplaceParameter(l.Parameters[0], param).Visit(l.Body),
            new ReplaceParameter(r.Parameters[0], param).Visit(r.Body));
        return Expression.Lambda<Func<T, bool>>(body, param);
    }
}

file sealed class ReplaceParameter(ParameterExpression from, ParameterExpression to) : ExpressionVisitor
{
    protected override Expression VisitParameter(ParameterExpression node) => node == from ? to : node;
}

public sealed class OverdueInvoice(DateOnly today) : Specification<Invoice>
{
    public override Expression<Func<Invoice, bool>> ToExpression() => i => !i.IsPaid && i.DueDate < today;
}

public sealed class LargeInvoice(decimal threshold) : Specification<Invoice>
{
    public override Expression<Func<Invoice, bool>> ToExpression() => i => i.Total >= threshold;
}

var spec = new OverdueInvoice(DateOnly.FromDateTime(DateTime.UtcNow)).And(new LargeInvoice(10_000));
var toChase = await db.Invoices.Where(spec.ToExpression()).ToListAsync(ct);   // translated to SQL
bool urgent = spec.IsSatisfiedBy(invoice);                                     // same rule in memory
` }],
      real: 'EF Core translates the expression trees that specifications produce; the Ardalis.Specification package is a popular implementation for .NET.',
      qa: [['Why do specifications usually expose an Expression<Func<T,bool>> rather than a Func<T,bool>?', 'An expression tree can be translated by EF Core into SQL, so the same rule filters in the database; a compiled Func could only run in memory.']],
      related: ['repository', 'expression-trees', 'interpreter']
    },
    {
      id: 'di-pattern',
      title: 'Dependency Injection',
      level: 1,
      tags: ['di', 'ioc', 'composition root'],
      summary: 'Instead of creating its dependencies, a class receives them from outside, usually through its constructor. Object graphs are assembled in one place, the **composition root** (`Program.cs`).',
      points: [
        '**Constructor injection** is the default: required dependencies are explicit and the object is valid after construction.',
        'Method injection passes a dependency to a single call; property injection is rarely appropriate.',
        'The composition root is the only place that knows concrete types; everything else depends on abstractions.',
        'DI makes testing easy: pass fakes to constructors.',
        'Too many constructor parameters signals a class doing too much (an SRP smell), not a DI problem.'
      ],
      use: ['Classes depend on services with side effects (IO, time, randomness) or multiple implementations.', 'You want explicit dependencies and easy testing.'],
      avoid: ['Injecting pure helpers or value objects that have no reason to vary.'],
      code: [{ src: c`
// Without DI: hidden, hard-wired dependencies
public class ReportService
{
    public byte[] Build() => new PdfRenderer().Render(new SqlReportRepository("Server=...").Load(DateTime.Now));
}

// With DI: explicit, replaceable dependencies
public sealed class ReportService(IReportRepository repo, IRenderer renderer, TimeProvider time)
{
    public async Task<byte[]> BuildAsync(CancellationToken ct) =>
        renderer.Render(await repo.LoadAsync(time.GetUtcNow(), ct));
}

// Composition root (Program.cs)
builder.Services.AddScoped<IReportRepository, SqlReportRepository>();
builder.Services.AddSingleton<IRenderer, PdfRenderer>();
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddScoped<ReportService>();

// Test
var sut = new ReportService(new FakeReportRepository(), new FakeRenderer(), new FakeTimeProvider());
` }],
      real: 'Microsoft.Extensions.DependencyInjection underpins ASP.NET Core, the Generic Host, Blazor, MAUI, Azure Functions and Aspire. Autofac, Lamar and others plug into the same abstractions.',
      qa: [['What is the composition root?', 'The single place near the app entry point (Program.cs) where concrete implementations are chosen and the object graph is wired; the rest of the code only depends on abstractions.']],
      related: ['dependency-injection', 'dip', 'service-locator']
    },
    {
      id: 'service-locator',
      title: 'Service Locator (anti-pattern)',
      level: 2,
      tags: ['service locator', 'anti-pattern', 'di'],
      summary: 'A class asks a global registry for its dependencies (`provider.GetService<T>()`) instead of receiving them. It hides dependencies and is widely considered an anti-pattern in application code.',
      points: [
        'Dependencies are invisible in the constructor, so you only discover them at run time, often as a null or exception.',
        'Tests must configure a container instead of passing fakes.',
        'Acceptable inside infrastructure: factories, middleware `InvokeAsync`, background services creating scopes, and framework integration code.',
        'If you inject `IServiceProvider` into a domain or application class, redesign: inject the specific dependency or a factory.'
      ],
      use: ['Framework plumbing that must resolve services dynamically (creating scopes, resolving by key at run time).'],
      avoid: ['Domain and application code; use constructor injection.'],
      code: [{ name: 'Anti-pattern.cs', src: c`
public class OrderService(IServiceProvider services)
{
    public async Task PlaceAsync(Order order)
    {
        var repo = services.GetRequiredService<IOrderRepository>();   // hidden dependency
        var email = services.GetService<IEmailSender>();               // might be null at run time
        await repo.AddAsync(order);
        await email!.SendAsync(order.Email, "Thanks");
    }
}
` }, { name: 'Better.cs', src: c`
public sealed class OrderService(IOrderRepository repo, IEmailSender email)
{
    public async Task PlaceAsync(Order order, CancellationToken ct)
    {
        await repo.AddAsync(order, ct);
        await email.SendAsync(order.Email, "Thanks", ct);
    }
}

// Legitimate infrastructure use: creating scopes in a singleton
public sealed class Worker(IServiceScopeFactory scopes) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var svc = scope.ServiceProvider.GetRequiredService<OrderService>();
        // ...
    }
}
` }],
      real: '`HttpContext.RequestServices`, `IServiceProvider` and `ActivatorUtilities` are service locators used internally by the framework, for example to create controllers and middleware.',
      qa: [['Why is Service Locator considered an anti-pattern in application code?', 'It hides a class\'s dependencies behind a global lookup, so missing registrations fail at run time, the API lies about what the class needs, and tests must configure a container.']],
      related: ['di-pattern', 'dependency-injection', 'singleton']
    },
    {
      id: 'null-object',
      title: 'Null Object',
      level: 1,
      tags: ['null object', 'defaults', 'polymorphism'],
      summary: 'Provide an object with neutral, do-nothing behaviour instead of `null`, so callers can use it without null checks.',
      points: [
        'Implements the same interface as real objects, but its methods do nothing or return safe defaults.',
        'Usually stateless and shared as a singleton (`NullLogger.Instance`).',
        'Good for optional collaborators: logging, metrics, notifications, discounts.',
        'Do not use it to hide real errors: a missing customer is usually a "not found" result, not a null object.'
      ],
      use: ['A dependency is optional and "do nothing" is a correct behaviour.', 'Null checks for the same object are scattered around the codebase.'],
      avoid: ['Absence is meaningful and callers must handle it explicitly.'],
      code: [{ src: c`
public interface IDiscount { decimal Apply(decimal amount); string Description { get; } }

public sealed class PercentageDiscount(decimal percent) : IDiscount
{
    public decimal Apply(decimal amount) => amount * (1 - percent / 100);
    public string Description => $"{percent}% off";
}

public sealed class NoDiscount : IDiscount
{
    public static readonly NoDiscount Instance = new();
    private NoDiscount() { }
    public decimal Apply(decimal amount) => amount;
    public string Description => "No discount";
}

IDiscount discount = coupon is null ? NoDiscount.Instance : new PercentageDiscount(coupon.Percent);
decimal total = discount.Apply(subtotal);    // no null checks needed
Console.WriteLine(discount.Description);
` }],
      real: '`NullLogger<T>.Instance`, `NullLoggerFactory`, `Stream.Null`, `TextWriter.Null`, `CancellationToken.None`, `Task.CompletedTask` and `Enumerable.Empty<T>()` are null objects.',
      qa: [['Name a null object in the .NET libraries.', 'NullLogger.Instance, Stream.Null, TextWriter.Null, CancellationToken.None or Enumerable.Empty<T>().']],
      related: ['strategy', 'nullable', 'singleton']
    },
    {
      id: 'result-pattern',
      title: 'Result pattern',
      level: 2,
      tags: ['result', 'errors', 'railway'],
      summary: 'Return an object that represents either success (with a value) or failure (with an error) instead of throwing exceptions for expected outcomes. The signature tells callers that failure is possible.',
      points: [
        'Use for expected domain outcomes: validation failures, not found, rule violations.',
        'Keep exceptions for bugs and infrastructure failures (database down, null reference).',
        'Typed errors (codes plus messages) map cleanly to HTTP ProblemDetails.',
        '"Railway-oriented" helpers (`Map`, `Bind`, `Match`) chain operations that may fail.',
        'Libraries: ErrorOr, FluentResults, OneOf, or a small hand-written type.'
      ],
      use: ['Failures are part of normal business flow and callers must handle them.'],
      avoid: ['Truly exceptional situations, or deep call stacks where every layer would just pass failures up unchanged.'],
      code: [{ src: c`
public sealed record Error(string Code, string Message)
{
    public static Error NotFound(string what) => new($"{what}.NotFound", $"{what} was not found.");
    public static Error Rule(string code, string message) => new(code, message);
}

public readonly struct Result<T>
{
    private Result(T? value, Error? error) { Value = value; Error = error; }
    public T? Value { get; }
    public Error? Error { get; }
    public bool IsSuccess => Error is null;

    public static Result<T> Ok(T value) => new(value, null);
    public static Result<T> Fail(Error error) => new(default, error);
    public static implicit operator Result<T>(T value) => Ok(value);
    public static implicit operator Result<T>(Error error) => Fail(error);

    public TOut Match<TOut>(Func<T, TOut> ok, Func<Error, TOut> fail) => IsSuccess ? ok(Value!) : fail(Error!);
}

public Result<Order> Ship(Order? order, DateTimeOffset now)
{
    if (order is null) return Error.NotFound("Order");
    if (!order.IsPaid) return Error.Rule("Order.NotPaid", "Only paid orders can be shipped.");
    order.MarkShipped(now);
    return order;
}

IResult response = Ship(order, now).Match(
    ok: o => Results.Ok(o.ToDto()),
    fail: e => e.Code.EndsWith("NotFound") ? Results.NotFound() : Results.Problem(e.Message, statusCode: 422));
` }],
      real: '`TryParse` methods (`bool` plus `out` value) are a lightweight result pattern; `HttpResponseMessage.IsSuccessStatusCode` and ASP.NET Core `IResult` model outcomes as values too.',
      qa: [['When should you prefer a Result over an exception?', 'When the failure is an expected business outcome that callers should handle (validation, not found, rule violation); exceptions are for unexpected failures.']],
      related: ['result-libraries', 'exceptions', 'error-handling', 'null-object']
    },
    {
      id: 'pipeline-pattern',
      title: 'Pipeline (middleware) pattern',
      level: 2,
      tags: ['pipeline', 'middleware', 'behaviors'],
      summary: 'Process a request through an ordered series of steps, each receiving the context and a `next` delegate. Each step can act before and after the rest of the pipeline, or stop it.',
      points: [
        'A functional take on Chain of Responsibility and Decorator: steps are composed into one delegate.',
        'Cross-cutting concerns (logging, validation, transactions, retries) live in reusable steps.',
        'The pipeline is built once at startup; per-request work is just delegate calls.',
        'Order is part of the design: document it and test it.'
      ],
      use: ['Every request or message needs the same sequence of cross-cutting steps.', 'You want steps to be added or removed by configuration.'],
      avoid: ['A fixed sequence of two calls; plain code is clearer.'],
      code: [{ src: c`
public delegate Task Step<TContext>(TContext context);

public sealed class Pipeline<TContext>
{
    private readonly List<Func<Step<TContext>, Step<TContext>>> _middleware = [];

    public Pipeline<TContext> Use(Func<TContext, Step<TContext>, Task> middleware)
    {
        _middleware.Add(next => ctx => middleware(ctx, next));
        return this;
    }

    public Step<TContext> Build(Step<TContext> terminal)
    {
        Step<TContext> app = terminal;
        for (int i = _middleware.Count - 1; i >= 0; i--) app = _middleware[i](app);
        return app;
    }
}

var run = new Pipeline<ImportJob>()
    .Use(async (job, next) => { var sw = Stopwatch.StartNew(); await next(job); Console.WriteLine($"took {sw.ElapsedMilliseconds}ms"); })
    .Use(async (job, next) => { if (job.Rows.Count == 0) return; await next(job); })        // short-circuit
    .Use(async (job, next) => { try { await next(job); } catch (Exception ex) { job.Error = ex.Message; } })
    .Build(job => SaveRowsAsync(job));

await run(new ImportJob(rows));
` }],
      real: 'ASP.NET Core `IApplicationBuilder` builds exactly this kind of delegate chain from `app.Use(...)` calls; MediatR behaviors, MassTransit filters and `HttpClient` handlers are pipelines.',
      qa: [['How is the ASP.NET Core middleware pipeline built?', 'Each Use registration wraps the next delegate; at startup they are composed in reverse order into a single RequestDelegate that runs per request.']],
      related: ['middleware', 'chain-of-responsibility', 'decorator', 'mediatr']
    },
    {
      id: 'dto-data-mapper',
      title: 'DTO and Data Mapper',
      level: 1,
      tags: ['dto', 'data mapper', 'active record'],
      summary: 'A **Data Transfer Object** carries data across a boundary (API, message) with no behaviour. A **Data Mapper** moves data between objects and the database while keeping them independent, the approach EF Core takes, unlike **Active Record** where entities save themselves.',
      points: [
        'Never expose EF entities directly from APIs: it leaks schema, causes over-posting and couples clients to your database.',
        'Separate request DTOs (input) from response DTOs (output); records make good DTOs.',
        'Data Mapper (EF Core, Dapper) keeps domain objects persistence-ignorant.',
        'Active Record (`order.Save()`) is simple for CRUD apps but mixes persistence into the domain.',
        'Map explicitly or with a source-generated mapper.'
      ],
      use: ['Data crosses a process or trust boundary.', 'API contracts must evolve independently from the database schema.'],
      avoid: ['Internal calls inside one module where the domain object is already the right shape.'],
      code: [{ src: c`
// Domain entity (persistence handled by EF Core: Data Mapper)
public class Customer
{
    public Guid Id { get; private set; }
    public string Name { get; private set; } = "";
    public string Email { get; private set; } = "";
    public bool IsAdmin { get; private set; }               // never settable from the API
    public string PasswordHash { get; private set; } = "";  // never returned by the API
}

// DTOs: the API contract
public sealed record RegisterCustomerRequest(string Name, string Email, string Password);
public sealed record CustomerResponse(Guid Id, string Name, string Email);

public static class CustomerMapping
{
    public static CustomerResponse ToResponse(this Customer c) => new(c.Id, c.Name, c.Email);
}

app.MapGet("/customers/{id:guid}", async (Guid id, ShopDb db) =>
    await db.Customers.FindAsync(id) is { } c ? Results.Ok(c.ToResponse()) : Results.NotFound());
` }],
      real: 'EF Core and Dapper are data mappers; ASP.NET Core model binding fills request DTOs; gRPC and OpenAPI generate DTO classes from contracts.',
      qa: [['Why not return EF Core entities directly from an API?', 'It exposes the database shape and sensitive fields, allows over-posting on input, can trigger lazy-loading or cycles during serialization, and couples clients to internal changes.']],
      related: ['object-mapping', 'owasp-aspnet', 'efcore-basics']
    },
    {
      id: 'identity-map',
      title: 'Identity Map',
      level: 3,
      tags: ['identity map', 'change tracking', 'ef core'],
      summary: 'Ensure each database row is loaded only once per unit of work by keeping a map of loaded objects by key. Two lookups for the same ID return the same instance.',
      points: [
        'Prevents two in-memory copies of the same row with conflicting changes.',
        'Acts as a first-level cache within the unit of work: `DbSet.FindAsync` checks the map before querying.',
        'EF Core\'s change tracker is the identity map; `AsNoTracking` skips it (and `AsNoTrackingWithIdentityResolution` dedupes without tracking).',
        'Long-lived contexts grow the map and return stale data: keep units of work short.'
      ],
      use: ['Within a unit of work, the same entity may be loaded through several paths.'],
      avoid: ['Read-only queries where duplicates do not matter: use no-tracking for speed.'],
      code: [{ src: c`
var a = await db.Customers.FirstAsync(c => c.Email == "ana@example.com", ct);
var b = await db.Customers.FindAsync([a.Id], ct);    // no query: found in the identity map
Console.WriteLine(ReferenceEquals(a, b));               // True

var c1 = await db.Customers.AsNoTracking().FirstAsync(c => c.Id == a.Id, ct);
Console.WriteLine(ReferenceEquals(a, c1));              // False: new instance each time

// Identity resolution without tracking
var orders = await db.Orders.Include(o => o.Customer)
    .AsNoTrackingWithIdentityResolution()               // orders of the same customer share one Customer instance
    .ToListAsync(ct);
` }],
      real: 'EF Core\'s `ChangeTracker` (with `DbSet.Find` and `Local`), NHibernate\'s session cache and `System.Text.Json` reference handling (`ReferenceHandler.Preserve`) apply the idea.',
      qa: [['Why does DbSet.FindAsync sometimes not hit the database?', 'It first checks the context\'s identity map (change tracker); if an entity with that key is already tracked, it returns that instance without a query.']],
      related: ['unit-of-work', 'efcore-performance', 'lazy-initialization']
    },
    {
      id: 'strongly-typed-ids',
      title: 'Strongly typed IDs',
      level: 2,
      tags: ['value objects', 'ids', 'type safety'],
      summary: 'Wrap identifiers in their own types (`OrderId`, `CustomerId`) instead of raw `Guid` or `int`, so the compiler stops you from passing a customer ID where an order ID belongs.',
      points: [
        'A `readonly record struct` gives value equality with no allocation.',
        'EF Core maps them with value converters; System.Text.Json and model binding need a converter or `IParsable<T>`.',
        'Libraries such as StronglyTypedId and Vogen generate the boilerplate (converters, parsing, validation).',
        'Combine with UUID v7 (`Guid.CreateVersion7()`, .NET 9) for sortable, index-friendly IDs.'
      ],
      use: ['Many entity types share the same key type and mix-ups are possible.', 'The domain model should make invalid calls unrepresentable.'],
      avoid: ['Tiny apps where the extra converters cost more than they save.'],
      code: [{ src: c`
public readonly record struct OrderId(Guid Value) : IParsable<OrderId>
{
    public static OrderId New() => new(Guid.CreateVersion7());         // time-ordered GUID (.NET 9)
    public override string ToString() => Value.ToString();
    public static OrderId Parse(string s, IFormatProvider? p) => new(Guid.Parse(s, p));
    public static bool TryParse(string? s, IFormatProvider? p, out OrderId id)
    {
        var ok = Guid.TryParse(s, p, out var g);
        id = new OrderId(g);
        return ok;
    }
}

public readonly record struct CustomerId(Guid Value);

public void Assign(OrderId order, CustomerId customer) { }
// Assign(customerId, orderId);   // compile error: arguments swapped

// EF Core mapping
modelBuilder.Entity<Order>().Property(o => o.Id).HasConversion(id => id.Value, v => new OrderId(v));

// Minimal API binds it from the route via IParsable
app.MapGet("/orders/{id}", (OrderId id) => $"Order {id}");
` }],
      real: 'The BCL uses distinct wrapper types such as `TimeSpan` instead of raw ticks, and ASP.NET Core binds any `IParsable<T>` type from route and query values.',
      qa: [['What bug does a strongly typed ID prevent?', 'Passing the wrong kind of identifier (for example a CustomerId where an OrderId is expected), which compiles silently when both are plain Guid or int.']],
      related: ['ddd-entities-value-objects', 'code-smells', 'efcore-modeling']
    },
    {
      id: 'feature-flags',
      title: 'Feature flags',
      level: 2,
      tags: ['feature flags', 'toggles', 'progressive delivery'],
      summary: 'Wrap new behaviour in a runtime switch so you can deploy code dark, roll it out gradually, run experiments, or turn it off instantly without a redeploy.',
      points: [
        '`Microsoft.FeatureManagement` reads flags from configuration and supports filters: percentage, time window, targeting by user or group.',
        'Release flags are temporary: remove them once a feature is fully rolled out to avoid flag debt.',
        'Ops flags (kill switches) and permission flags can live longer; name and document them.',
        'Test both paths of a flag, and keep flag checks at the edges rather than deep in domain logic.',
        'OpenFeature is a vendor-neutral API with a .NET SDK for providers such as LaunchDarkly, Flagsmith and flagd.'
      ],
      use: ['You want trunk-based development with incomplete features merged safely.', 'Risky changes should roll out gradually or be reversible instantly.'],
      avoid: ['Long-lived branching logic that should really be configuration or separate products.'],
      code: [{ name: 'Program.cs', src: c`
builder.Services.AddFeatureManagement();

app.MapGet("/checkout", async (IFeatureManager features, CheckoutV1 v1, CheckoutV2 v2) =>
    await features.IsEnabledAsync("NewCheckout") ? v2.Render() : v1.Render());

// Gate a whole endpoint
app.MapGet("/beta/recommendations", () => Results.Ok()).WithFeatureGate("Recommendations");
` }, { name: 'appsettings.json', lang: 'json', src: c`
{
  "FeatureManagement": {
    "NewCheckout": {
      "EnabledFor": [
        { "Name": "Microsoft.Percentage", "Parameters": { "Value": 20 } }
      ]
    },
    "Recommendations": false
  }
}
` }],
      real: 'Microsoft.FeatureManagement, Azure App Configuration feature flags, and the OpenFeature .NET SDK provide feature flags for .NET apps.',
      qa: [['Why should release feature flags be removed after rollout?', 'Each flag doubles code paths to understand and test; stale flags accumulate as technical debt and can be toggled accidentally.']],
      related: ['configuration', 'strangler-fig', 'strategy']
    }
  ]
});
