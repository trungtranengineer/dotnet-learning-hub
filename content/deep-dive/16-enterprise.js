DN.deepDive({
  'repository': {
    details: [
      "A repository mediates between the domain and data mapping layers, acting like an in-memory collection of domain objects. Application code asks it for an order, changes the order through its methods, and hands it back to be saved, without knowing whether the data lives in PostgreSQL, a document database or a test fake.",
      "### One per aggregate, with intention-revealing methods",
      "In Domain-Driven Design, repositories exist for **aggregate roots**, not for every table. An `Order` aggregate with its lines and shipping address is loaded and saved as a whole through `IOrderRepository`; there is no `IOrderLineRepository`, because lines must only change through the order, which protects its invariants. Repository methods should reveal intent (`PaidButNotShippedSinceAsync(cutoff)`) rather than expose `IQueryable<T>`, which would let query construction, `Include` decisions and provider quirks leak into every caller.",
      "### EF Core already has one",
      "`DbSet<T>` is already a repository and `DbContext` already a unit of work. A generic `IRepository<T>` with `GetAll`, `Add`, `Update`, `Delete` and `Save` wrapped around EF Core usually removes features (projections, `Include`, paging, `AsNoTracking`) and adds nothing, and a `Save` per repository breaks the unit of work across aggregates. In a straightforward application, using the `DbContext` directly in handlers is a legitimate choice.",
      "### When repositories pay off",
      "Repositories earn their keep when the domain project must not depend on EF Core (Clean Architecture), when unit tests should run against simple in-memory fakes, when several data sources sit behind one interface (current orders in SQL, archived orders in blob storage), or when a team wants to keep data access decisions in one reviewed place. Even then, read models for screens and reports can bypass repositories and project straight into DTOs, as CQRS suggests."
    ],
    examples: [
      c`
// Aggregate: Order with its lines, always loaded and saved as a whole
public interface IOrderRepository
{
    Task<Order?> GetAsync(OrderId id, CancellationToken ct);
    void Add(Order order);
}

// No IOrderLineRepository: lines change only through the order
//   order.AddLine("BEANS-1KG", 2, 18.90m);
//   order.RemoveLine("FILTER-100");
// so its invariants (at most 50 lines, no changes after payment) cannot be bypassed.
`,
      c`
// Leaky: every caller builds its own query, with its own Include and filtering decisions
public interface ILeakyOrderRepository { IQueryable<Order> Query(); }
var late = await repo.Query().Include(o => o.Lines)
    .Where(o => o.Status == OrderStatus.Paid && o.PaidAt < cutoff).ToListAsync(ct);

// Intention-revealing: the repository owns the query
public interface IOrderRepository
{
    Task<Order?> GetAsync(OrderId id, CancellationToken ct);
    Task<IReadOnlyList<Order>> PaidButNotShippedSinceAsync(DateTimeOffset cutoff, CancellationToken ct);
    void Add(Order order);
}

public sealed class EfOrderRepository(ShopDb db) : IOrderRepository
{
    public Task<Order?> GetAsync(OrderId id, CancellationToken ct) =>
        db.Orders.Include(o => o.Lines).SingleOrDefaultAsync(o => o.Id == id, ct);

    public async Task<IReadOnlyList<Order>> PaidButNotShippedSinceAsync(DateTimeOffset cutoff, CancellationToken ct) =>
        await db.Orders.Include(o => o.Lines)
            .Where(o => o.Status == OrderStatus.Paid && o.PaidAt < cutoff)
            .ToListAsync(ct);

    public void Add(Order order) => db.Orders.Add(order);
}
`,
      c`
// A generic wrapper that re-exposes DbSet<T> with fewer features
public interface IRepository<T> where T : class
{
    Task<T?> GetByIdAsync(int id);
    Task<List<T>> GetAllAsync();       // loads the whole table
    Task AddAsync(T entity);
    Task UpdateAsync(T entity);
    Task DeleteAsync(T entity);
    Task SaveAsync();                  // a commit per repository breaks the unit of work
}
// No projections, no Include, no paging, no AsNoTracking.

// DbSet<T> already IS a repository and DbContext already IS a unit of work:
public sealed class GetProductHandler(ShopDb db)
{
    public Task<ProductDto?> HandleAsync(int id, CancellationToken ct) =>
        db.Products.Where(p => p.Id == id)
            .Select(p => new ProductDto(p.Id, p.Name, p.Price))
            .SingleOrDefaultAsync(ct);
}
`,
      c`
// 1. The domain project has no EF Core reference: the interface lives in Shop.Domain,
//    the EF Core implementation in Shop.Infrastructure.

// 2. Unit tests use a fake, with no database
public sealed class InMemoryOrderRepository : IOrderRepository
{
    private readonly Dictionary<OrderId, Order> _orders = new();
    public Task<Order?> GetAsync(OrderId id, CancellationToken ct) => Task.FromResult(_orders.GetValueOrDefault(id));
    public void Add(Order order) => _orders[order.Id] = order;
}

// 3. Several data sources behind one interface: recent orders in SQL, older ones archived to blobs
public sealed class OrderHistory(ShopDb db, IOrderArchive archive) : IOrderHistory
{
    public async Task<Order?> GetAsync(OrderId id, CancellationToken ct) =>
        await db.Orders.SingleOrDefaultAsync(o => o.Id == id, ct)
        ?? await archive.LoadAsync(id, ct);
}
`,
      c`
// Screens and reports query directly with projections: no aggregate, no repository
app.MapGet("/api/customers/{id}/orders", async (string id, ShopDb db, CancellationToken ct) =>
    await db.Orders
        .AsNoTracking()
        .Where(o => o.CustomerId == id)
        .OrderByDescending(o => o.PlacedAt)
        .Select(o => new OrderSummaryDto(o.Reference, o.PlacedAt, o.Status.ToString(), o.Total))
        .Take(20)
        .ToListAsync(ct));

// Writes go through the repository and the aggregate; reads take the shortest path (CQRS).
`
    ]
  },

  'unit-of-work': {
    details: [
      "A Unit of Work keeps track of everything changed during a business transaction and writes all of it in one go, so either every change is stored or none is. Paying for an order might update the order, insert a payment and reserve stock; the unit of work commits these together and resolves the order in which statements must run.",
      "### EF Core's DbContext",
      "`DbContext` is a unit of work. Its change tracker records new, modified and deleted entities, and `SaveChangesAsync` turns them into SQL statements executed in a single database transaction, rolling back if any of them fails. You rarely need to build this yourself.",
      "### Hiding it behind an interface",
      "When the application layer must not depend on EF Core, expose a minimal `IUnitOfWork` with just `SaveChangesAsync`. The `DbContext` can implement it directly, since it already has a matching method, and DI registers the same scoped instance under both types. Handlers then load aggregates through repositories, call domain methods, and commit through the unit of work.",
      "### Scope and side effects",
      "A unit of work should cover one request or one use case: scoped lifetime in web apps, and an explicit scope per item in background jobs, so one failure does not poison the rest. The commit is also the natural moment to deal with side effects: dispatch domain events raised by aggregates, and write integration messages to an **outbox** table in the same transaction, so state changes and published messages can never disagree."
    ],
    examples: [
      c`
var order = await db.Orders.Include(o => o.Lines).SingleAsync(o => o.Id == orderId, ct);
order.MarkPaid(paymentId, now);                          // UPDATE orders ...

db.Payments.Add(new Payment(orderId, amount, paymentId)); // INSERT INTO payments ...

var stock = await db.Stock.SingleAsync(s => s.Sku == "BEANS-1KG", ct);
stock.Reserve(2);                                        // UPDATE stock ...

await db.SaveChangesAsync(ct);   // all three statements in one transaction: all or nothing
`,
      c`
// Application layer: knows only small abstractions
public interface IUnitOfWork
{
    Task<int> SaveChangesAsync(CancellationToken ct = default);
}

public sealed class PayOrderHandler(IOrderRepository orders, IUnitOfWork unitOfWork, TimeProvider clock)
{
    public async Task HandleAsync(OrderId id, string paymentId, CancellationToken ct)
    {
        var order = await orders.GetAsync(id, ct) ?? throw new OrderNotFoundException(id);
        order.MarkPaid(paymentId, clock.GetUtcNow());
        await unitOfWork.SaveChangesAsync(ct);
    }
}

// Infrastructure: DbContext already has the matching method, so it implements the interface as is
public sealed class ShopDb(DbContextOptions<ShopDb> options) : DbContext(options), IUnitOfWork { /* ... */ }

builder.Services.AddDbContext<ShopDb>(o => o.UseNpgsql(connectionString));
builder.Services.AddScoped<IUnitOfWork>(sp => sp.GetRequiredService<ShopDb>());   // same instance per request
`,
      c`
// AddDbContext registers ShopDb as scoped: one unit of work per HTTP request
builder.Services.AddDbContext<ShopDb>(o => o.UseNpgsql(connectionString));

// Background work has no request scope, so create one per unit of work
public sealed class NightlyInvoicing(IServiceScopeFactory scopes, ICustomerIds customers) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        foreach (string customerId in await customers.WithUninvoicedOrdersAsync(ct))
        {
            await using var scope = scopes.CreateAsyncScope();          // a fresh DbContext per customer
            var handler = scope.ServiceProvider.GetRequiredService<InvoiceCustomerHandler>();
            await handler.HandleAsync(customerId, ct);                  // one failure does not poison the rest
        }
    }
}
`,
      c`
public sealed class ShopDb(DbContextOptions<ShopDb> options) : DbContext(options), IUnitOfWork
{
    public DbSet<OutboxMessage> OutboxMessages => Set<OutboxMessage>();

    public override async Task<int> SaveChangesAsync(CancellationToken ct = default)
    {
        // Domain events raised by aggregates become outbox rows in the SAME transaction
        var events = ChangeTracker.Entries<IHasDomainEvents>()
            .SelectMany(entry => entry.Entity.DequeueEvents())
            .ToList();

        foreach (var domainEvent in events)
            OutboxMessages.Add(OutboxMessage.From(domainEvent));

        return await base.SaveChangesAsync(ct);   // state changes and their messages commit atomically
    }
}
// A background publisher sends unsent outbox rows to the broker and marks them as sent.
`
    ]
  },

  'specification': {
    details: [
      "A specification encapsulates a business rule that answers one question: does this object satisfy the rule? `OverdueInvoice`, `EligibleForFreeShipping` and `ActiveSubscription` become named, reusable objects instead of conditions copied into services, queries and reports, where they drift apart over time.",
      "### In memory and in the database",
      "In .NET a specification typically exposes an `Expression<Func<T, bool>>`. The same definition can then be compiled and evaluated in memory (`IsSatisfiedBy(invoice)`) and handed to EF Core's `Where`, which translates it into SQL. One definition of 'overdue' serves the reminder email check, the dunning query and the finance dashboard.",
      "### Combining safely",
      "Specifications are often combined with `And`, `Or` and `Not`. Combining expression trees needs care: each lambda has its own parameter, and simply joining two bodies with `Expression.AndAlso` leaves the second body referring to a parameter that is not part of the new lambda, which fails at run time. The fix is to rebind the second expression's parameter to the first one's with a small `ExpressionVisitor`, producing a single lambda EF Core can translate.",
      "### Libraries and restraint",
      "**Ardalis.Specification** packages criteria together with includes, ordering, paging and projections, and evaluates them against EF Core (or in memory), which keeps complex query definitions named and testable. Use specifications for rules that are business-significant or reused; turning every trivial `Where(p => p.Sku == sku)` into a class adds ceremony and hides simple queries behind indirection."
    ],
    examples: [
      c`
public abstract class Specification<T>
{
    private Func<T, bool>? _compiled;

    public abstract Expression<Func<T, bool>> ToExpression();
    public bool IsSatisfiedBy(T candidate) => (_compiled ??= ToExpression().Compile())(candidate);
}

public sealed class OverdueInvoice(DateOnly today) : Specification<Invoice>
{
    public override Expression<Func<Invoice, bool>> ToExpression() =>
        invoice => !invoice.IsPaid && invoice.DueDate < today;
}

var overdue = new OverdueInvoice(DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime));

bool sendReminder = overdue.IsSatisfiedBy(invoice);                               // in memory
var toChase = await db.Invoices.Where(overdue.ToExpression()).ToListAsync(ct);    // translated to SQL
`,
      c`
// The rule has the name the business uses, and exactly one definition
public sealed class EligibleForFreeShipping : Specification<Order>
{
    public override Expression<Func<Order, bool>> ToExpression() =>
        order => order.Subtotal >= 50m
              && !order.Lines.Any(line => line.IsBulky)
              && order.ShippingCountry != "US";
}

// Reused by the checkout page, the "spend 4.10 EUR more for free shipping" banner,
// and the monthly shipping-cost report, which can no longer disagree.
`,
      c`
public sealed class AndSpecification<T>(Specification<T> left, Specification<T> right) : Specification<T>
{
    public override Expression<Func<T, bool>> ToExpression()
    {
        var l = left.ToExpression();
        var r = right.ToExpression();
        ParameterExpression parameter = l.Parameters[0];

        // Rebind r's parameter to l's, so both bodies refer to the same variable
        Expression rightBody = new ReplaceParameter(r.Parameters[0], parameter).Visit(r.Body);
        return Expression.Lambda<Func<T, bool>>(Expression.AndAlso(l.Body, rightBody), parameter);
    }

    private sealed class ReplaceParameter(ParameterExpression from, ParameterExpression to) : ExpressionVisitor
    {
        protected override Expression VisitParameter(ParameterExpression node) => node == from ? to : node;
    }
}

// Naive version: Expression.AndAlso(l.Body, r.Body) keeps r's own parameter, which the new lambda
// does not declare, so compiling or translating it fails at run time.
var toChase = await db.Invoices
    .Where(new AndSpecification<Invoice>(new OverdueInvoice(today), new LargeInvoice(500m)).ToExpression())
    .ToListAsync(ct);
`,
      c`
// Package Ardalis.Specification: criteria, includes, ordering and paging in one named object
public sealed class OverdueInvoicesPage : Specification<Invoice>
{
    public OverdueInvoicesPage(DateOnly today, int page, int pageSize = 50)
    {
        Query.Where(i => !i.IsPaid && i.DueDate < today)
             .Include(i => i.Customer)
             .OrderBy(i => i.DueDate)
             .Skip((page - 1) * pageSize)
             .Take(pageSize);
    }
}

// Package Ardalis.Specification.EntityFrameworkCore
var invoices = await db.Invoices
    .WithSpecification(new OverdueInvoicesPage(today, page: 1))
    .ToListAsync(ct);
`,
      c`
// Overkill: a class for a one-off, self-explanatory filter
public sealed class ProductBySku(string sku) : Specification<Product>
{
    public override Expression<Func<Product, bool>> ToExpression() => p => p.Sku == sku;
}
var p1 = await db.Products.FirstOrDefaultAsync(new ProductBySku(sku).ToExpression(), ct);

// Just write the query
var p2 = await db.Products.FirstOrDefaultAsync(p => p.Sku == sku, ct);

// Keep specifications for rules with a business name that are reused:
// OverdueInvoice, EligibleForFreeShipping, ActiveSubscription.
`
    ]
  },

  'di-pattern': {
    details: [
      "Dependency Injection means a class receives the objects it depends on from outside instead of creating or locating them itself. It is the technique that puts the Dependency Inversion Principle into practice, and it is built into ASP.NET Core and the .NET generic host through `Microsoft.Extensions.DependencyInjection`.",
      "### Forms of injection",
      "**Constructor injection** is the default: required dependencies appear as constructor parameters (often a primary constructor), so they are explicit, the compiler enforces them, and the object is valid as soon as it exists. **Method injection** passes a dependency to a single call, useful when it varies per call; Minimal API handlers and MVC `[FromServices]` parameters are framework-driven method injection. **Property injection** leaves dependencies optional and easy to forget; Microsoft's container does not support it except in Blazor components, which use `[Inject]` because the framework creates them.",
      "### The composition root",
      "All concrete types are wired together in one place, the **composition root**: `Program.cs`, usually organised into extension methods per module (`AddOrdersModule`, `AddInfrastructure`). Everything else depends on abstractions or on concrete classes received through constructors. Changing an email provider or a storage backend becomes a one-line change in the composition root.",
      "### Testing and design feedback",
      "Constructor injection makes testing straightforward: create the class with fakes or simple implementations, no container needed. It also gives honest design feedback. A constructor with ten parameters is not a problem with DI; it is a class doing too much, and the answer is to split it by responsibility or use case, not to hide its dependencies behind a service locator or a 'dependency bag' parameter."
    ],
    examples: [
      c`
public sealed class RefundService(
    IPaymentGateway payments,
    IOrderRepository orders,
    TimeProvider clock,
    ILogger<RefundService> logger)
{
    // Every dependency is required and visible, and the object is usable as soon as it exists.
    public async Task<RefundResult> RefundAsync(RefundRequest request, CancellationToken ct)
    {
        var order = await orders.GetAsync(request.OrderId, ct);
        if (order is null) return RefundResult.OrderNotFound;
        if (request.Amount > order.RefundableAmount) return RefundResult.TooLarge;

        await payments.RefundAsync(order.PaymentId, request.Amount, ct);
        order.RecordRefund(request.Amount, clock.GetUtcNow());
        logger.LogInformation("Refunded {Amount} on order {OrderId}", request.Amount, order.Id);
        return RefundResult.Refunded;
    }
}
`,
      c`
// Method injection: the dependency is needed for one call, or differs per call
public decimal TotalWithVat(ITaxRates rates) => Subtotal * (1 + rates.For(ShippingCountry));   // on Cart

// Minimal APIs resolve handler parameters per request: method injection by the framework
app.MapPost("/api/refunds", (RefundRequest request, RefundService refunds, CancellationToken ct) =>
    refunds.RefundAsync(request, ct));

// Property injection: optional and easy to forget (Microsoft DI does not fill it in)
public sealed class ReportGenerator
{
    public ILogger? Logger { get; set; }       // null unless someone remembers to set it
}
// Blazor components are the exception: the framework creates them, so they use [Inject] properties.
`,
      c`
// Program.cs is the composition root: the only place that names concrete implementations
builder.Services.AddScoped<IOrderRepository, EfOrderRepository>();
builder.Services.AddScoped<IPaymentGateway, StripePaymentGateway>();
builder.Services.AddSingleton<IEmailSender, SmtpEmailSender>();
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddScoped<RefundService>();

// Larger apps group registrations per module
builder.Services.AddOrdersModule(builder.Configuration);
builder.Services.AddCatalogModule(builder.Configuration);

// RefundService and everything it uses know only interfaces; switching email providers
// is a one-line change here.
`,
      c`
[Fact]
public async Task Refund_larger_than_the_refundable_amount_is_rejected()
{
    var orders = new InMemoryOrderRepository();
    orders.Add(TestOrders.Paid(id: 1042, amountPaid: 38.97m));
    var payments = new FakePaymentGateway();

    // No container: just pass fakes to the constructor
    var service = new RefundService(payments, orders, new FakeTimeProvider(), NullLogger<RefundService>.Instance);

    var result = await service.RefundAsync(new RefundRequest(1042, 50m), CancellationToken.None);

    Assert.Equal(RefundResult.TooLarge, result);
    Assert.Empty(payments.Refunds);        // nothing was sent to the payment provider
}
`,
      c`
// Eleven dependencies: the container resolves them fine, but the class plainly does too much
public sealed class OrderService(
    ShopDb db, IPaymentGateway payments, IEmailSender email, IPdfRenderer pdf, IWarehouseApi warehouse,
    ILoyaltyService loyalty, ITaxRates taxes, ICouponService coupons, IFraudCheck fraud,
    IMetrics metrics, ILogger<OrderService> logger)
{
    /* 1,400 lines */
}

// The fix is a better design, not a parameter object that bundles all dependencies:
// split by use case, each with three or four dependencies
public sealed class PlaceOrderHandler(IOrderRepository orders, IPaymentGateway payments, IFraudCheck fraud) { /* ... */ }
public sealed class SendInvoiceHandler(IOrderRepository orders, IPdfRenderer pdf, IEmailSender email) { /* ... */ }
`
    ]
  },

  'service-locator': {
    details: [
      "A service locator is an object that classes ask for their dependencies at run time: `services.GetRequiredService<IPaymentGateway>()` inside a method instead of an `IPaymentGateway` constructor parameter. Mark Seemann's widely cited analysis classifies it as an anti-pattern for application code, even though it can look like a convenient form of dependency injection.",
      "### Hidden dependencies",
      "A constructor that takes `IServiceProvider` says 'I might need anything'. The real dependencies are buried in method bodies, discovered only by reading every line or when a request fails because something was not registered. `GetService` returns `null` for missing registrations, which turns configuration mistakes into `NullReferenceException`s far from their cause. The compiler, which would flag a missing constructor argument, cannot help.",
      "### Harder tests",
      "Testing a class that uses a locator means building and configuring a container just to supply its collaborators, and keeping that configuration in sync with whatever the class happens to resolve internally. With constructor injection, a test simply passes fakes, and adding a dependency breaks the test at compile time instead of at run time.",
      "### Where it is legitimate",
      "Resolving services from a provider is appropriate in infrastructure code that bridges the container and the framework: factories, middleware (`InvokeAsync` parameters are resolved per request), background services that create a scope per unit of work, and framework integration code. If an application or domain class receives `IServiceProvider`, redesign it: inject the specific dependency, a collection of implementations, a keyed service, or a purpose-built factory."
    ],
    examples: [
      { name: 'Anti-pattern.cs', src: c`
public sealed class CheckoutService(IServiceProvider services)
{
    public async Task<CheckoutResult> CheckoutAsync(Cart cart, CancellationToken ct)
    {
        var payments = services.GetRequiredService<IPaymentGateway>();
        var fraud = services.GetService<IFraudCheck>();      // null if someone forgot to register it

        if (await fraud!.AssessAsync(cart, ct) == FraudVerdict.Reject)   // NullReferenceException in production
            return CheckoutResult.Rejected;
        /* ... */
    }
}
// The constructor says "needs IServiceProvider", which means "needs anything". The real
// dependencies are found by reading every line, or when a request fails at run time.
` },
      c`
// Testing the locator version: build a container just to supply three fakes
var provider = new ServiceCollection()
    .AddSingleton<IPaymentGateway>(new FakePaymentGateway())
    .AddSingleton<IFraudCheck>(new AlwaysApprove())
    .AddSingleton<IOrderRepository>(new InMemoryOrderRepository())
    .BuildServiceProvider();
var locatorVersion = new CheckoutService(provider);

// Testing the constructor-injection version
var injectedVersion = new CheckoutService(new FakePaymentGateway(), new AlwaysApprove(), new InMemoryOrderRepository());
// Add a fourth dependency and this line stops compiling; the container version fails only at run time.
`,
      c`
// Middleware: InvokeAsync parameters are resolved per request, so scoped services are fine here
public sealed class TenantMiddleware(RequestDelegate next)
{
    public async Task InvokeAsync(HttpContext context, ITenantStore tenants)
    {
        context.Items["Tenant"] = await tenants.FindByHostAsync(context.Request.Host.Host);
        await next(context);
    }
}

// Background service: a singleton that needs scoped services creates a scope per unit of work
public sealed class OutboxPublisher(IServiceScopeFactory scopes) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(5));
        while (await timer.WaitForNextTickAsync(ct))
        {
            await using var scope = scopes.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<OutboxDispatcher>().DispatchPendingAsync(ct);
        }
    }
}
// Infrastructure at the edge of the container: this is where resolving services belongs.
`,
      { name: 'Better.cs', src: c`
// Smell: an application service pulls exporters out of the container by type
public sealed class LocatorExportService(IServiceProvider sp)
{
    public Task<byte[]> ExportAsync(string format, Report report) => format switch
    {
        "csv" => sp.GetRequiredService<CsvExporter>().ExportAsync(report),
        "pdf" => sp.GetRequiredService<PdfExporter>().ExportAsync(report),
        _ => throw new NotSupportedException(format)
    };
}

// Better: inject exactly what it needs, here every exporter indexed by format
public sealed class ExportService(IEnumerable<IReportExporter> exporters)
{
    private readonly Dictionary<string, IReportExporter> _byFormat = exporters.ToDictionary(e => e.Format);

    public Task<byte[]> ExportAsync(string format, Report report) =>
        _byFormat.TryGetValue(format, out var exporter)
            ? exporter.ExportAsync(report)
            : throw new NotSupportedException($"Unknown export format '{format}'");
}
// Alternatives: keyed services ([FromKeyedServices("pdf")] IReportExporter pdf) or a dedicated factory.
` }
    ]
  },

  'null-object': {
    details: [
      "The Null Object pattern replaces `null` with an object that implements the expected interface but does nothing, or returns a neutral value. Callers can use the collaborator unconditionally, and the 'no behaviour' case becomes an explicit, testable object rather than a scattering of `if (x != null)` checks.",
      "### Shape",
      "A null object implements the same interface as the real implementations, and its methods are no-ops or return safe defaults: zero discount, no log output, an empty list of recommendations. It holds no state, so a single shared instance is enough, conventionally exposed as a static `Instance` property. .NET ships several: `NullLogger<T>.Instance`, `NullLoggerFactory.Instance`, `Stream.Null`, `TextWriter.Null` and `CancellationToken.None` in spirit.",
      "### Good uses",
      "Null objects suit **optional collaborators** whose absence should simply mean 'nothing happens': logging and metrics in libraries and tests, notifications that are disabled in an environment, a discount policy for customers without one, a no-op cache in development. Choosing the null object at the composition root keeps the rest of the code free of conditionals.",
      "### Do not hide real absence",
      "Null objects are wrong when absence is meaningful. A customer that does not exist is a 'not found' outcome the caller must handle; returning an empty 'null customer' lets the code carry on and ship an order to an empty address. Use null objects for optional behaviour, and nullable types, results or exceptions for missing data."
    ],
    examples: [
      c`
public interface IDiscountPolicy { decimal DiscountFor(Cart cart); }

public sealed class LoyaltyDiscount(decimal rate) : IDiscountPolicy
{
    public decimal DiscountFor(Cart cart) => Math.Round(cart.Subtotal * rate, 2);
}

// Null Object: same interface, safe "do nothing" behaviour
public sealed class NoDiscount : IDiscountPolicy
{
    public static readonly NoDiscount Instance = new();
    private NoDiscount() { }
    public decimal DiscountFor(Cart cart) => 0m;
}

IDiscountPolicy policy = customer.Tier == Tier.Gold ? new LoyaltyDiscount(0.10m) : NoDiscount.Instance;
decimal total = cart.Subtotal - policy.DiscountFor(cart);   // no null check anywhere
`,
      c`
// The framework's own null objects: stateless, shared, allocation-free
ILogger<RefundService> logger = NullLogger<RefundService>.Instance;
ILoggerFactory loggerFactory = NullLoggerFactory.Instance;
Stream discard = Stream.Null;

// In a library: logging is optional for callers, and the code never checks for null
public sealed class SupplierFeedReader(ILogger<SupplierFeedReader>? logger = null)
{
    private readonly ILogger _logger = logger ?? NullLogger<SupplierFeedReader>.Instance;

    public void Read(string path) => _logger.LogInformation("Reading supplier feed {Path}", path);
}
`,
      c`
// Metrics are optional: in tests and local runs, plug in a null object instead of if-checks
public interface ICheckoutMetrics
{
    void OrderPlaced(decimal total);
    void PaymentDeclined(string reason);
}

public sealed class NullCheckoutMetrics : ICheckoutMetrics
{
    public static readonly NullCheckoutMetrics Instance = new();
    public void OrderPlaced(decimal total) { }
    public void PaymentDeclined(string reason) { }
}

// The decision is made once, at the composition root
bool metricsEnabled = builder.Configuration.GetValue<bool>("Metrics:Enabled");
builder.Services.AddSingleton<OtelCheckoutMetrics>();
builder.Services.AddSingleton<ICheckoutMetrics>(sp => metricsEnabled
    ? sp.GetRequiredService<OtelCheckoutMetrics>()
    : NullCheckoutMetrics.Instance);
`,
      c`
// Wrong: a "null customer" hides a real problem, and the order ships to an empty address
public Customer GetCustomer(string id) => _db.Customers.Find(id) ?? Customer.Empty;
await shipping.BookAsync(order, GetCustomer(order.CustomerId).Address, ct);

// Right: a missing customer is an outcome the caller has to deal with
public async Task<Customer?> FindCustomerAsync(string id, CancellationToken ct) =>
    await _db.Customers.FindAsync([id], ct);

var customer = await FindCustomerAsync(order.CustomerId, ct)
    ?? throw new InvalidOperationException($"Order {order.Id} references unknown customer {order.CustomerId}");
// Null objects are for optional BEHAVIOUR (no discount, no logging), not for missing DATA.
`
    ]
  },

  'result-pattern': {
    details: [
      "The Result pattern makes the possible outcomes of an operation explicit in its return type: either a value, or an error describing why there is none. Instead of throwing `CouponExpiredException`, `Redeem` returns a result the caller must inspect, and the signature itself documents that failure is a normal possibility.",
      "### Results for outcomes, exceptions for faults",
      "Use results for **expected domain outcomes**: validation failures, not found, business rule violations such as an expired coupon or a refund larger than the amount paid. Keep **exceptions** for bugs (null references, broken invariants) and infrastructure failures (database unavailable, network timeout), which callers usually cannot handle locally and should reach a global handler that logs them with a stack trace. Converting every exception into a result hides real problems; throwing for every validation failure makes normal control flow expensive and invisible.",
      "### Typed errors and HTTP",
      "Errors work best as typed data: a stable machine-readable code (`coupon.expired`), a human-readable message, and a kind (validation, not found, conflict). The kind maps directly to an HTTP status and the whole error to an RFC 9457 ProblemDetails response, in one shared place, so every endpoint reports failures consistently.",
      "### Composition and libraries",
      "'Railway-oriented' helpers chain operations that may fail: `Map` transforms a successful value, `Bind` calls the next fallible step, and `Match` handles both tracks at the end, so the first failure flows straight through without nested `if` statements. Libraries such as ErrorOr, FluentResults and OneOf provide these types ready-made; a small hand-written `Result<T>` of a few dozen lines is also common and has no dependencies."
    ],
    examples: [
      c`
public enum ErrorKind { Validation, NotFound, Conflict }
public sealed record Error(string Code, string Message, ErrorKind Kind);

public readonly record struct Result<T>
{
    public T? Value { get; }
    public Error? Error { get; }
    public bool IsSuccess => Error is null;

    private Result(T? value, Error? error) => (Value, Error) = (value, error);
    public static implicit operator Result<T>(T value) => new(value, null);
    public static implicit operator Result<T>(Error error) => new(default, error);
}

// Expected outcomes are part of the signature, not hidden exceptions
public Result<Coupon> Redeem(string code, Cart cart, DateTimeOffset now)
{
    var coupon = _coupons.Find(code);
    if (coupon is null)
        return new Error("coupon.not_found", $"Coupon {code} does not exist", ErrorKind.NotFound);
    if (coupon.ExpiresAt < now)
        return new Error("coupon.expired", "This coupon has expired", ErrorKind.Validation);
    if (cart.Subtotal < coupon.MinimumSpend)
        return new Error("coupon.minimum_spend", $"Spend at least {coupon.MinimumSpend:0.00} EUR to use this coupon", ErrorKind.Validation);
    return coupon;
}
`,
      c`
public async Task<Result<Refund>> RefundAsync(int orderId, decimal amount, CancellationToken ct)
{
    var order = await db.Orders.FindAsync([orderId], ct);

    // Expected business outcomes: results
    if (order is null)
        return new Error("order.not_found", $"Order {orderId} does not exist", ErrorKind.NotFound);
    if (amount > order.RefundableAmount)
        return new Error("refund.too_large", "The refund exceeds the amount left to refund", ErrorKind.Validation);

    // The database being down or the payment API timing out is not a business outcome:
    // let it throw, so the global exception handler logs it with a stack trace and returns 500.
    return await payments.RefundAsync(order.PaymentId, amount, ct);
}
`,
      c`
public static class ResultHttpExtensions
{
    public static IResult ToHttp<T>(this Result<T> result, Func<T, IResult> onSuccess) =>
        result.IsSuccess
            ? onSuccess(result.Value!)
            : Results.Problem(
                title: result.Error!.Message,
                statusCode: result.Error.Kind switch
                {
                    ErrorKind.Validation => StatusCodes.Status400BadRequest,
                    ErrorKind.NotFound => StatusCodes.Status404NotFound,
                    ErrorKind.Conflict => StatusCodes.Status409Conflict,
                    _ => StatusCodes.Status500InternalServerError
                },
                extensions: new Dictionary<string, object?> { ["code"] = result.Error.Code });
}

app.MapPost("/api/cart/coupon", (ApplyCouponRequest req, CouponService coupons, CartSession session, TimeProvider clock) =>
    coupons.Redeem(req.Code, session.Cart, clock.GetUtcNow()).ToHttp(c => Results.Ok(new { c.Code, c.PercentOff })));
// 400 { "title": "This coupon has expired", "status": 400, "code": "coupon.expired" }
`,
      c`
public static class ResultExtensions
{
    public static Result<TOut> Map<TIn, TOut>(this Result<TIn> r, Func<TIn, TOut> map) =>
        r.IsSuccess ? map(r.Value!) : r.Error!;

    public static Result<TOut> Bind<TIn, TOut>(this Result<TIn> r, Func<TIn, Result<TOut>> next) =>
        r.IsSuccess ? next(r.Value!) : r.Error!;

    public static TOut Match<TIn, TOut>(this Result<TIn> r, Func<TIn, TOut> onSuccess, Func<Error, TOut> onError) =>
        r.IsSuccess ? onSuccess(r.Value!) : onError(r.Error!);
}

// Each step runs only if the previous one succeeded; the first failure goes straight to Match
string message = ParseQuantity(input)                     // Result<int>
    .Bind(quantity => stock.Reserve("BEANS-1KG", quantity)) // Result<Reservation>
    .Map(reservation => reservation.ExpiresAt)             // Result<DateTimeOffset>
    .Match(
        expiresAt => $"Reserved until {expiresAt:HH:mm}",
        error => $"Could not reserve: {error.Message}");
`,
      c`
// The same "order not found" outcome with each library (each line uses its own package)
ErrorOr<Refund> a = Error.NotFound("order.not_found", "Order 1042 does not exist");          // ErrorOr
OneOf<Refund, NotFound, ValidationFailed> b = new NotFound();                                // OneOf
Result<Refund> c = Result.Fail(new Error("Order 1042 does not exist")
    .WithMetadata("code", "order.not_found"));                                               // FluentResults

// Or the hand-written Result<T> above: about forty lines, no dependency,
// and exactly the features your codebase uses.
`
    ]
  },

  'pipeline-pattern': {
    details: [
      "The pipeline (or middleware) pattern composes a sequence of processing steps into a single callable. Each step receives the context and a delegate for the rest of the pipeline, does its work before or after calling it, or decides not to call it at all. It is the functional form of Chain of Responsibility and Decorator, and it is how ASP.NET Core processes every HTTP request.",
      "### Reusable cross-cutting steps",
      "Pipelines are ideal for concerns that apply to every item flowing through: logging and timing, validation that can stop processing early, authentication and authorization, transactions wrapped around the remaining steps, retries, caching and exception handling. Each concern is written once as a small step and reused across pipelines, while the core work stays free of them.",
      "### Built once, invoked many times",
      "A pipeline is composed once, at startup or when first needed, by wrapping each step around the next from the end backwards. The result is a single delegate; processing an item is just a chain of delegate calls with no list to walk and no reflection. ASP.NET Core's `app.Use...` calls run exactly once and produce one `RequestDelegate` that every request invokes.",
      "### Order is part of the design",
      "Because each step wraps the ones after it, order changes behaviour: an exception handler must come first to catch failures from everything after it, authentication must precede authorization, and a transaction step should enclose only the steps that write data. Document the intended order next to the composition and cover the important orderings with tests, such as 'an unauthenticated request receives 401, not 500'."
    ],
    examples: [
      c`
// A step receives the context and the rest of the pipeline, and decides whether and when to call it
public delegate Task ImportStep(ImportContext context, Func<ImportContext, Task> next);

public sealed class ImportPipelineBuilder
{
    private readonly List<ImportStep> _steps = [];

    public ImportPipelineBuilder Use(ImportStep step) { _steps.Add(step); return this; }

    public Func<ImportContext, Task> Build(Func<ImportContext, Task> terminal)
    {
        Func<ImportContext, Task> pipeline = terminal;
        for (int i = _steps.Count - 1; i >= 0; i--)          // wrap from the end backwards
        {
            ImportStep step = _steps[i];
            var next = pipeline;
            pipeline = context => step(context, next);
        }
        return pipeline;                                     // one delegate for the whole chain
    }
}
// The same composition ASP.NET Core performs for middleware.
`,
      c`
Func<ImportContext, Task> import = new ImportPipelineBuilder()
    .Use(async (ctx, next) =>                                        // logging and timing
    {
        long started = Stopwatch.GetTimestamp();
        await next(ctx);
        logger.LogInformation("Imported {File} in {ElapsedMs} ms",
            ctx.FileName, Stopwatch.GetElapsedTime(started).TotalMilliseconds);
    })
    .Use(async (ctx, next) =>                                        // validation: may stop early
    {
        if (ctx.Rows.Count == 0) { ctx.Fail("The file contains no rows"); return; }
        await next(ctx);
    })
    .Use(async (ctx, next) =>                                        // a transaction around the rest
    {
        var db = ctx.Services.GetRequiredService<ShopDb>();
        await using var tx = await db.Database.BeginTransactionAsync(ctx.CancellationToken);
        await next(ctx);
        if (ctx.Succeeded) await tx.CommitAsync(ctx.CancellationToken);
    })
    .Build(ctx => ctx.Services.GetRequiredService<PriceWriter>().SaveAsync(ctx.Rows, ctx.CancellationToken));
`,
      c`
// Composed once, when the singleton is created...
builder.Services.AddSingleton(sp => new ImportPipeline(new ImportPipelineBuilder()
    .Use(ImportSteps.LogDuration(sp.GetRequiredService<ILogger<ImportPipeline>>()))
    .Use(ImportSteps.RejectEmptyFiles)
    .Use(ImportSteps.InTransaction)
    .Build(ImportSteps.SavePrices)));

public sealed record ImportPipeline(Func<ImportContext, Task> Run);

// ...and invoked for every file: only delegate calls, nothing is rebuilt
await using var scope = scopes.CreateAsyncScope();
await pipeline.Run(new ImportContext(fileName, rows, scope.ServiceProvider, ct));

// ASP.NET Core works the same way: the app.Use... calls run once at startup and produce
// one RequestDelegate that every request invokes.
`,
      c`
var app = builder.Build();

// Order is behaviour. Documented here, and tested below.
app.UseExceptionHandler();      // 1. outermost: turns exceptions from every later step into ProblemDetails
app.UseHttpsRedirection();      // 2.
app.UseAuthentication();        // 3. who is calling?
app.UseAuthorization();         // 4. are they allowed? needs the user set by step 3
app.MapOrderEndpoints();

// A test for an ordering the API relies on
[Fact]
public async Task Unauthenticated_requests_get_401_not_500()
{
    var response = await factory.CreateClient().GetAsync("/api/orders/1042");
    Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
}
`
    ]
  },

  'dto-data-mapper': {
    details: [
      "A **Data Transfer Object** (DTO) is a simple object that carries data across a boundary, such as an HTTP API, a message queue or a process boundary, with no behaviour of its own. A **Data Mapper** is a layer that moves data between domain objects and the database while keeping them independent of each other. Both patterns exist to keep internal models free to change without breaking the outside world.",
      "### Never expose entities",
      "Returning EF Core entities from an API couples clients to your database schema: renaming a column breaks a mobile app. It leaks fields that should stay internal (password hashes, fraud flags, cost prices), lazy-loaded navigation properties can serialise half the database or loop forever, and binding requests to entities allows **over-posting**, where clients set properties they should not. Response DTOs define exactly what clients see; request DTOs define exactly what they may send.",
      "### Separate input from output",
      "Request and response shapes differ: clients send a rating and text, while responses include server-generated ids, timestamps, author names and verification flags. Using one DTO for both invites clients to submit fields they should not control. C# records, with positional or `required` init-only properties, make concise, immutable DTOs.",
      "### Data Mapper versus Active Record",
      "With a Data Mapper (EF Core, Dapper, NHibernate), domain classes have no persistence code: no base class, no `Save()` method, ideally no attributes, and mapping configuration lives in the infrastructure layer. **Active Record**, where an object loads and saves itself (`subscriber.Save()`), is simple and productive for CRUD screens but ties every domain object to the database, complicating testing and transactions across several objects. Map between DTOs and domain objects explicitly, or with a source-generated mapper, so the mapping is visible and checked at compile time."
    ],
    examples: [
      c`
// Exposes the entity: internal fields leak, navigations may serialise huge graphs,
// and renaming a column breaks every client
app.MapGet("/api/customers/{id}", async (string id, ShopDb db) => await db.Customers.FindAsync(id));
// {"id":"cus_381","email":"li@example.com","passwordHash":"AQAAAAIAAYag...","isFraudSuspect":true,"orders":[...]}

// A response DTO is a deliberate contract
public sealed record CustomerProfileDto(string Id, string Name, string Email, string Tier);

app.MapGet("/api/customers/{id}", async (string id, ShopDb db) =>
    await db.Customers
        .Where(c => c.Id == id)
        .Select(c => new CustomerProfileDto(c.Id, c.Name, c.Email, c.Tier.ToString()))
        .SingleOrDefaultAsync() is { } dto
            ? Results.Ok(dto)
            : Results.NotFound());
`,
      c`
// Input: only what the client may send
public sealed record CreateReviewRequest(string Sku, int Rating, string Text);

// Output: what the client may see, including server-generated values
public sealed record ReviewResponse(
    Guid Id, string Sku, int Rating, string Text,
    string AuthorName, DateTimeOffset CreatedAt, bool IsVerifiedPurchase);

app.MapPost("/api/reviews", async (CreateReviewRequest request, ReviewService reviews,
    ClaimsPrincipal user, CancellationToken ct) =>
{
    ReviewResponse created = await reviews.CreateAsync(request, user.FindFirstValue("sub")!, ct);
    return Results.Created($"/api/reviews/{created.Id}", created);
});
// One shared DTO for both directions would let clients send Id, CreatedAt or IsVerifiedPurchase.
`,
      c`
// Domain class: no base class, no attributes, no Save method, no knowledge of tables
public sealed class Subscription
{
    public SubscriptionId Id { get; private set; }
    public string CustomerId { get; private set; } = "";
    public DateOnly NextDelivery { get; private set; }
    public bool IsPaused { get; private set; }

    public void Pause() => IsPaused = true;
    public void SkipNextDelivery() => NextDelivery = NextDelivery.AddMonths(1);
}

// The data mapper (EF Core) is configured in the infrastructure layer
public sealed class SubscriptionConfiguration : IEntityTypeConfiguration<Subscription>
{
    public void Configure(EntityTypeBuilder<Subscription> b)
    {
        b.ToTable("subscriptions");
        b.Property(s => s.Id).HasConversion(id => id.Value, value => new SubscriptionId(value));
        b.Property(s => s.NextDelivery).HasColumnName("next_delivery_on");
    }
}
`,
      c`
// Active Record: the object loads and saves itself. Quick for CRUD screens...
public sealed class NewsletterSubscriber
{
    public int Id { get; set; }
    public string Email { get; set; } = "";

    public static NewsletterSubscriber? Find(int id) { /* SELECT ... */ }
    public void Save() { /* INSERT or UPDATE ... */ }
    public void Delete() { /* DELETE ... */ }
}

var subscriber = NewsletterSubscriber.Find(42)!;
subscriber.Email = "li.new@example.com";
subscriber.Save();
// ...but persistence is now part of every domain object: unit tests need a database, and a
// transaction across several objects (order + stock + payment) has no natural home.
`,
      c`
// Explicit mapping: a plain method, easy to read, debug and refactor
public static class ReviewMappings
{
    public static ReviewResponse ToResponse(this Review r) =>
        new(r.Id, r.Sku, r.Rating, r.Text, r.Author.DisplayName, r.CreatedAt, r.IsVerifiedPurchase);
}

// Or source-generated (Mapperly): the same code, written at build time (use one or the other)
[Mapper]
public static partial class ReviewMapper
{
    [MapProperty("Author.DisplayName", nameof(ReviewResponse.AuthorName))]
    public static partial ReviewResponse ToResponseDto(this Review review);
}
`
    ]
  },

  'identity-map': {
    details: [
      "An Identity Map ensures that each database row is loaded into at most one object within a unit of work. When code asks for the same entity twice, it gets the same instance back, so changes made through either reference land on one object and are saved once, instead of two copies overwriting each other.",
      "### A first-level cache",
      "The map also acts as a cache scoped to the unit of work. `DbSet.FindAsync` checks the map first and returns an already tracked entity without querying the database. LINQ queries always go to the database, but when a returned row matches a tracked entity, EF Core returns the existing instance (keeping any unsaved changes) rather than creating a new one.",
      "### EF Core's change tracker",
      "In EF Core the change tracker is the identity map. Tracking queries register every entity they return. `AsNoTracking()` skips the map entirely, which is faster for read-only data but means that the same row appearing several times in a result (the same customer on 300 orders) becomes several separate objects. `AsNoTrackingWithIdentityResolution()` sits in between: entities are not tracked, but duplicates within one query are resolved to a single instance.",
      "### Keep units of work short",
      "Because the map lives as long as the `DbContext`, a long-lived context accumulates every entity it has ever loaded, using more memory and making change detection slower, and it keeps serving cached instances that other processes have since changed. This is one of the main reasons `DbContext` instances should be short-lived: scoped per request in web apps, created per unit of work with `IDbContextFactory` in background jobs and desktop apps."
    ],
    examples: [
      c`
// Two loads of the same row in one DbContext return the SAME object
var a = await db.Products.SingleAsync(p => p.Sku == "BEANS-1KG", ct);
var b = await db.Products.SingleAsync(p => p.Id == a.Id, ct);
Console.WriteLine(ReferenceEquals(a, b));     // True

a.Price = 17.90m;
b.Stock -= 2;                                 // both changes land on one object...
await db.SaveChangesAsync(ct);                // ...saved in one UPDATE, nothing overwritten
`,
      c`
var product = await db.Products.FindAsync([42], ct);    // SELECT ... WHERE id = 42
var again = await db.Products.FindAsync([42], ct);      // no query: served from the identity map

product!.Price = 15.90m;                                 // unsaved change
var viaQuery = await db.Products.SingleAsync(p => p.Id == 42, ct);
// LINQ always queries the database, but returns the tracked instance:
Console.WriteLine(viaQuery.Price);                       // 15.90, the unsaved value is kept
`,
      c`
// Tracking (the default): one instance per row, registered in the change tracker
var tracked = await db.Orders.Include(o => o.Customer).ToListAsync(ct);

// AsNoTracking: no identity map. 300 orders from one customer give 300 Customer objects
var flat = await db.Orders.AsNoTracking().Include(o => o.Customer).ToListAsync(ct);

// Not tracked, but duplicates within the query are merged: 1 Customer object
var deduplicated = await db.Orders.AsNoTrackingWithIdentityResolution().Include(o => o.Customer).ToListAsync(ct);
`,
      c`
public sealed class PriceService(ShopDb db)          // accidentally kept alive for hours
{
    public async Task<decimal> PriceOfAsync(int productId) =>
        (await db.Products.FindAsync(productId))!.Price;   // after the first call: from the identity map
}
// An admin changes the price in another process; this context keeps returning the old one,
// and its change tracker grows with every entity it has ever loaded.

// Keep units of work short: scoped per request, or a fresh context per job from a factory
public sealed class PriceSync(IDbContextFactory<ShopDb> factory)
{
    public async Task RunAsync(CancellationToken ct)
    {
        await using var db = await factory.CreateDbContextAsync(ct);
        /* ... */
    }
}
`
    ]
  },

  'strongly-typed-ids': {
    details: [
      "Strongly typed IDs wrap a primitive key such as a `Guid`, `int` or `string` in a dedicated type per entity: `OrderId`, `CustomerId`, `ProductId`. The compiler then refuses to pass a customer id where an order id is expected, a class of bug that plain `Guid` parameters make easy and that tests rarely catch until production.",
      "### The type",
      "A `readonly record struct OrderId(Guid Value)` gives value equality, a readable `ToString`, no heap allocation and negligible overhead. Factory methods such as `OrderId.New()` centralise how ids are created, and the type is a natural place for parsing, formatting and prefix rules.",
      "### Plumbing",
      "Infrastructure must learn the new types. EF Core maps them with value converters, configured per property or once for all ids in `ConfigureConventions`. ASP.NET Core model binding for route and query values works when the type implements `IParsable<T>`. System.Text.Json serialises a record struct as an object (`{\"Value\":\"...\"}`) unless you add a `JsonConverter` that writes the bare value. Source generators such as **Vogen** and **StronglyTypedId** produce all of this boilerplate, plus validation, from a one-line declaration.",
      "### Choosing the underlying value",
      "Random version 4 GUIDs scatter inserts across an index, causing page splits and fragmentation. Version 7 GUIDs (`Guid.CreateVersion7()`, .NET 9) begin with a millisecond timestamp, so new ids sort after older ones: generated by the application like any GUID, yet inserted near the end of the index like an identity column. PostgreSQL compares `uuid` values byte by byte, so v7 inserts are sequential there; SQL Server orders `uniqueidentifier` by its last bytes first, so check your database's ordering before relying on it."
    ],
    examples: [
      c`
public readonly record struct OrderId(Guid Value);
public readonly record struct CustomerId(Guid Value);

// With plain Guids, swapped arguments compile and refund the wrong thing:
//   Task RefundAsync(Guid orderId, Guid customerId, decimal amount);
//   await RefundAsync(customerId, orderId, 15m);

// With typed ids, the same mistake does not compile:
//   Task RefundAsync(OrderId orderId, CustomerId customerId, decimal amount);
//   await RefundAsync(customerId, orderId, 15m);   // error CS1503: cannot convert from 'CustomerId' to 'OrderId'

var id = new OrderId(Guid.CreateVersion7());
Console.WriteLine(id == new OrderId(id.Value));   // True: value equality, no heap allocation
`,
      c`
public readonly record struct OrderId(Guid Value) : IParsable<OrderId>
{
    public static OrderId New() => new(Guid.CreateVersion7());
    public override string ToString() => Value.ToString();

    public static OrderId Parse(string s, IFormatProvider? provider) => new(Guid.Parse(s, provider));
    public static bool TryParse(string? s, IFormatProvider? provider, out OrderId result)
    {
        bool ok = Guid.TryParse(s, provider, out Guid guid);
        result = new OrderId(guid);
        return ok;
    }
}

// EF Core: a value converter (or one convention for every id type in ConfigureConventions)
modelBuilder.Entity<Order>().Property(o => o.Id).HasConversion(id => id.Value, value => new OrderId(value));

// Minimal APIs bind route and query values through IParsable<T>
app.MapGet("/api/orders/{id}", (OrderId id, IOrderReader orders, CancellationToken ct) => orders.GetAsync(id, ct));

// System.Text.Json: without a converter the id serialises as {"Value":"0193..."}; add a JsonConverter<OrderId>.
`,
      c`
// Package Vogen: a source generator writes the boilerplate, including validation
[ValueObject<Guid>(conversions: Conversions.EfCoreValueConverter | Conversions.SystemTextJson | Conversions.TypeConverter)]
public readonly partial struct OrderId { }

[ValueObject<string>]
public readonly partial struct Sku
{
    private static Validation Validate(string value) =>
        value.Length is > 0 and <= 32 ? Validation.Ok : Validation.Invalid("A SKU has 1 to 32 characters");
}

var sku = Sku.From("BEANS-1KG");      // Sku.From("") throws ValueObjectValidationException
// Generated: equality, ToString, parsing, and EF Core / JSON / TypeConverter support.
// StronglyTypedId is a lighter alternative focused on ids.
`,
      c`
Guid id = Guid.CreateVersion7();            // .NET 9
Console.WriteLine(id.Version);              // 7
// The first 48 bits are a Unix timestamp in milliseconds, so ids created later sort later.

public readonly record struct OrderId(Guid Value)
{
    public static OrderId New() => new(Guid.CreateVersion7());
}

// Random v4 GUIDs insert at random positions in an index (page splits, fragmentation);
// v7 ids land near the end, like an identity column, but are generated by the application.
// PostgreSQL compares uuid byte by byte, so this holds there; SQL Server sorts uniqueidentifier
// by its last bytes first, so verify the ordering of your database before relying on it.
`
    ]
  },

  'feature-flags': {
    details: [
      "Feature flags (feature toggles) let you change application behaviour at run time without deploying new code. They decouple deployment from release: code for a new checkout can be deployed dark, enabled for staff, then for 10% of customers, then for everyone, and switched off in seconds if something goes wrong.",
      "### Microsoft.FeatureManagement",
      "`Microsoft.FeatureManagement` reads flags from configuration, so they can come from `appsettings.json`, environment variables or Azure App Configuration and change without a restart. Feature filters decide when a flag is on: `Microsoft.Percentage` for a random share of evaluations, `Microsoft.TimeWindow` for a scheduled period, and `Microsoft.Targeting` for specific users, groups or a stable percentage of users. Code asks `IFeatureManager.IsEnabledAsync(\"NewCheckout\")`, and ASP.NET Core integration adds feature-gated endpoints, filters and tag helpers.",
      "### Kinds of flags",
      "**Release flags** hide unfinished or rolling-out features and should be temporary: once a feature is fully released, remove the flag and the old code path, or flags accumulate into debt where nobody knows which are live and every combination doubles the paths to test. **Ops flags** (kill switches that disable expensive features under load) and **permission flags** (features for certain plans or customers) are long-lived; give them clear names, owners and documentation.",
      "### Using flags well",
      "Check flags at the edges, in endpoints, composition roots or UI, and keep domain logic free of flag checks, so business rules stay readable. Test both paths of every flag while it exists. Choose safe defaults for when the flag source is unavailable. **OpenFeature** is a CNCF vendor-neutral API with a .NET SDK, so application code can evaluate flags the same way whether the provider is flagd, LaunchDarkly, Flagsmith, Unleash or another service."
    ],
    examples: [
      { name: 'Program.cs', src: c`
builder.Services.AddFeatureManagement();     // reads the "FeatureManagement" configuration section

app.MapPost("/api/checkout", async (CheckoutRequest request, IFeatureManager features,
    CheckoutV1 v1, CheckoutV2 v2, CancellationToken ct) =>
    await features.IsEnabledAsync("NewCheckout")
        ? await v2.HandleAsync(request, ct)
        : await v1.HandleAsync(request, ct));

// appsettings.json
// "FeatureManagement": {
//   "NewCheckout": {
//     "EnabledFor": [ { "Name": "Microsoft.Percentage", "Parameters": { "Value": 20 } } ]
//   },
//   "ChristmasBanner": {
//     "EnabledFor": [ { "Name": "Microsoft.TimeWindow",
//                       "Parameters": { "Start": "2026-12-01T00:00:00Z", "End": "2026-12-27T00:00:00Z" } } ]
//   }
// }
// Percentage is random per evaluation; use Microsoft.Targeting for a stable per-customer rollout.
` },
      c`
// Release flags get a planned removal date, and a test that refuses to forget them
public static class ReleaseFlags
{
    public static readonly (string Name, DateOnly RemoveBy)[] All =
    [
        ("NewCheckout", new DateOnly(2026, 12, 15)),
        ("ReviewPhotos", new DateOnly(2027, 1, 31)),
    ];
}

[Fact]
public void No_release_flag_is_past_its_removal_date()
{
    var today = DateOnly.FromDateTime(DateTime.UtcNow);
    var overdue = ReleaseFlags.All.Where(f => f.RemoveBy < today).Select(f => f.Name).ToList();
    Assert.True(overdue.Count == 0,
        $"Remove these flags and their old code paths, or extend them deliberately: {string.Join(", ", overdue)}");
}
`,
      c`
public static class FeatureFlags
{
    // Release flag: temporary, removed after the rollout (see ReleaseFlags for the date)
    public const string NewCheckout = "Release.NewCheckout";

    // Ops flag (kill switch): long-lived. Turns off product recommendations when the
    // recommendation service struggles, so product pages stay fast. Owner: platform team.
    public const string Recommendations = "Ops.Recommendations";

    // Permission flag: long-lived. Bulk ordering for business accounts only. Owner: B2B team.
    public const string BulkOrdering = "Permission.BulkOrdering";
}
`,
      c`
// The flag is checked at the edge; the shipping-rate classes know nothing about flags
app.MapGet("/api/shipping/quote", async (decimal weightKg, IFeatureManagerSnapshot features,
    ClassicShippingRates classic, ZoneShippingRates zones) =>
{
    IShippingRates rates = await features.IsEnabledAsync("NewShippingRates") ? zones : classic;
    return Results.Ok(rates.Quote(weightKg));
});

// Test BOTH paths while the flag exists
[Theory]
[InlineData(true, 640)]
[InlineData(false, 720)]
public async Task Quote_uses_the_rates_selected_by_the_flag(bool newRates, int expectedCents)
{
    var client = factory.WithWebHostBuilder(b =>
        b.UseSetting("FeatureManagement:NewShippingRates", newRates.ToString())).CreateClient();

    decimal quote = await client.GetFromJsonAsync<decimal>("/api/shipping/quote?weightKg=6");
    Assert.Equal(expectedCents / 100m, quote);
}
`,
      c`
// OpenFeature: one vendor-neutral API, whichever service evaluates the flags
await Api.Instance.SetProviderAsync(new FlagdProvider(new Uri("http://flagd:8013")));  // or LaunchDarkly, Flagsmith...
FeatureClient flags = Api.Instance.GetClient("shop-api");

EvaluationContext context = EvaluationContext.Builder()
    .SetTargetingKey(customerId)        // stable per customer: the same answer on every request
    .Set("country", "NL")
    .Set("tier", "gold")
    .Build();

bool newCheckout = await flags.GetBooleanValueAsync("new-checkout", defaultValue: false, context);
// defaultValue is returned when the provider cannot be reached: make it the safe choice.
`
    ]
  }
});
