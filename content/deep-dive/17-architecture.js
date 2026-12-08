DN.deepDive({
  'layered-architecture': {
    details: [
      "Layered (N-tier) architecture splits an application into horizontal layers, typically presentation, business logic and data access, where each layer depends only on the one below it. It has been the default structure for business applications for decades, and many .NET solutions still have `Web`, `Business` and `DataAccess` projects.",
      "### Why it is popular",
      "Layers are easy to explain and navigate: UI code is in one place, business services in another, database code in a third. For applications that are mostly forms over data, such as back-office screens, admin tools and simple CRUD APIs, this is a reasonable and productive starting point with little ceremony.",
      "### Its weaknesses",
      "The dependency direction is the main problem. Business logic depends on data access, so the database design shapes the domain model (EF entities double as business objects), business rules are written against `DbContext` and table structures, and unit-testing a discount rule requires a data layer. Layers also cut across features: adding a field to checkout touches entities, migrations, repositories, DTOs, services, view models, controllers and views in three projects. As the application grows, the 'business' layer tends to become a set of anaemic services manipulating data objects.",
      "### The evolution",
      "Clean, Hexagonal and Onion architectures keep the idea of separating concerns but **invert the dependency** between business logic and infrastructure: the core defines interfaces for what it needs, and the data access layer implements them. Vertical slice architecture instead organises code by feature rather than by technical layer. Both are responses to the same pain points."
    ],
    examples: [
      { name: 'Structure', lang: 'text', src: c`
Shop.sln
  Shop.Web                          references Shop.Business
    Controllers/OrdersController.cs
    Views/Orders/Index.cshtml
  Shop.Business                     references Shop.DataAccess
    Services/OrderService.cs
    Dtos/OrderDto.cs
  Shop.DataAccess                   references EF Core
    ShopDbContext.cs
    Entities/Order.cs               (EF entities double as the "domain model")
    Repositories/OrderRepository.cs

Dependencies point down:  Web -> Business -> DataAccess -> database
` },
      c`
// A CRUD-heavy back office (suppliers, price lists, users): layers are simple and familiar
public sealed class SupplierService(SupplierRepository suppliers)
{
    public Task<List<Supplier>> ListAsync() => suppliers.GetAllAsync();
    public Task<Supplier?> GetAsync(int id) => suppliers.GetByIdAsync(id);

    public async Task UpdateAsync(int id, SupplierForm form)
    {
        var supplier = await suppliers.GetByIdAsync(id) ?? throw new KeyNotFoundException($"Supplier {id}");
        supplier.Name = form.Name;
        supplier.Email = form.Email;
        await suppliers.SaveAsync();
    }
}
// Little business logic, mostly forms over data: anyone can find their way around.
`,
      c`
// Shop.Business references Shop.DataAccess, so business rules are written against EF Core
public sealed class DiscountService(ShopDbContext db)            // a concrete DbContext
{
    public async Task<decimal> DiscountForAsync(int customerId)
    {
        var customer = await db.Customers.Include(c => c.Orders).SingleAsync(c => c.Id == customerId);
        return customer.Orders.Count(o => o.Status == "Completed") >= 5 ? 0.05m : 0m;
    }
}
// Unit testing the 5% rule needs a database, and the rule is shaped by the tables:
// a "Completed" string column, and a navigation that loads every order the customer ever placed.
`,
      { lang: 'text', src: c`
Feature: "customers can add a gift message to an order"

  Shop.DataAccess/Entities/Order.cs               add a GiftMessage column
  Shop.DataAccess/Migrations/20261208_Gift.cs     new migration
  Shop.DataAccess/Repositories/OrderRepository.cs
  Shop.Business/Dtos/OrderDto.cs                  add GiftMessage
  Shop.Business/Services/OrderService.cs          validation and mapping
  Shop.Web/Models/CheckoutViewModel.cs            add GiftMessage
  Shop.Web/Controllers/CheckoutController.cs
  Shop.Web/Views/Checkout/Index.cshtml

One small feature: eight files in three projects.
` },
      { lang: 'text', src: c`
Layered:
  Web -> Business -> DataAccess              business logic depends on data access

Clean, Onion, Hexagonal:
  Web            -> Application -> Domain
  Infrastructure -> Application              data access depends on the core, implementing
                                             interfaces the core defines (IOrderRepository)

The arrows between business logic and the database are reversed: the core no longer
knows which database, ORM or SDK is used.
` }
    ]
  },

  'clean-architecture': {
    details: [
      "Clean Architecture, described by Robert C. Martin, arranges code in concentric layers with one rule: source-code dependencies point inward, towards the business logic. The innermost code knows nothing about databases, web frameworks or external services; those are details at the edge that depend on the core, not the other way around.",
      "### The layers in a .NET solution",
      "A typical .NET implementation uses four projects. **Domain** holds entities, value objects, domain events and business rules, and references nothing. **Application** holds use cases (commands, queries and their handlers) and the interfaces they need from the outside world, such as `IOrderRepository`, `IEmailSender` and `IPaymentGateway`. **Infrastructure** implements those interfaces with EF Core, message brokers, SMTP, blob storage and HTTP clients. **Presentation** (an ASP.NET Core API, Blazor app or worker) exposes use cases to users and other systems, and its `Program.cs` is the composition root that wires everything together.",
      "### Benefits",
      "The domain and application layers compile and test without a database, web server or vendor SDK, so business rules get fast, focused unit tests. Infrastructure choices become replaceable: moving from SQL Server to PostgreSQL, or from one email provider to another, touches one project. The structure also makes the important code, the business rules, easy to find.",
      "### Costs",
      "More projects, more interfaces, and mapping between entities, DTOs and persistence models. For a CRUD application with little business logic, that is ceremony without payoff, and a simpler layered or vertical slice structure serves better. Many teams also adopt it pragmatically: one Application layer using EF Core directly through an `IApplicationDbContext` interface, rather than a repository per aggregate."
    ],
    examples: [
      c`
// Shop.Domain: entities, value objects, events and rules. No package references at all.
public sealed class Order
{
    private readonly List<OrderLine> _lines = [];
    private readonly List<IDomainEvent> _events = [];

    public OrderId Id { get; private set; } = OrderId.New();
    public CustomerId CustomerId { get; private set; }
    public OrderStatus Status { get; private set; } = OrderStatus.Draft;
    public IReadOnlyList<OrderLine> Lines => _lines;
    public IReadOnlyList<IDomainEvent> Events => _events;
    public decimal Total => _lines.Sum(l => l.Quantity * l.UnitPrice);

    public void Place(DateTimeOffset now)
    {
        if (_lines.Count == 0) throw new DomainException("An order needs at least one line");
        Status = OrderStatus.Placed;
        _events.Add(new OrderPlaced(Id, CustomerId, Total, now));
    }
}
`,
      { name: 'PlaceOrder.cs', src: c`
// Shop.Application: use cases plus the interfaces they need (implemented elsewhere)
public interface IOrderRepository
{
    Task<Order?> GetAsync(OrderId id, CancellationToken ct);
    void Add(Order order);
}
public interface IUnitOfWork { Task<int> SaveChangesAsync(CancellationToken ct = default); }

public sealed record PlaceOrderCommand(OrderId OrderId);

public sealed class PlaceOrderHandler(IOrderRepository orders, IUnitOfWork unitOfWork, TimeProvider clock)
{
    public async Task<Result> HandleAsync(PlaceOrderCommand command, CancellationToken ct)
    {
        var order = await orders.GetAsync(command.OrderId, ct);
        if (order is null) return Result.NotFound($"Order {command.OrderId} was not found");

        order.Place(clock.GetUtcNow());          // the rule lives in the domain
        await unitOfWork.SaveChangesAsync(ct);
        return Result.Success();
    }
}
` },
      c`
// Shop.Infrastructure: references Shop.Application and implements its interfaces
public sealed class EfOrderRepository(ShopDbContext db) : IOrderRepository
{
    public Task<Order?> GetAsync(OrderId id, CancellationToken ct) =>
        db.Orders.Include(o => o.Lines).SingleOrDefaultAsync(o => o.Id == id, ct);

    public void Add(Order order) => db.Orders.Add(order);
}

public static class InfrastructureRegistration
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration config)
    {
        services.AddDbContext<ShopDbContext>(o => o.UseNpgsql(config.GetConnectionString("Shop")));
        services.AddScoped<IOrderRepository, EfOrderRepository>();
        services.AddScoped<IUnitOfWork>(sp => sp.GetRequiredService<ShopDbContext>());
        services.AddSingleton<IEmailSender, SmtpEmailSender>();
        return services;
    }
}
`,
      c`
// Shop.Api: endpoints call use cases; Program.cs is the composition root
var builder = WebApplication.CreateBuilder(args);
builder.Services.AddApplication();                          // handlers, validators
builder.Services.AddInfrastructure(builder.Configuration);   // EF Core, email, storage

var app = builder.Build();

app.MapPost("/api/orders/{id:guid}/place", async (Guid id, PlaceOrderHandler handler, CancellationToken ct) =>
    (await handler.HandleAsync(new PlaceOrderCommand(new OrderId(id)), ct)).ToHttp());

app.Run();
`,
      { name: 'Projects', lang: 'text', src: c`
Project references (arrows point at what a project depends on)

  Shop.Api ----------------> Shop.Application ------> Shop.Domain
     |                              ^
     +--> Shop.Infrastructure ------+     (Infrastructure implements Application's interfaces)

Benefits: Domain and Application compile and test without a database, web server or SDK;
          EF Core, the email provider or the broker can be replaced at the edge.
Costs:    four projects, an interface per outside dependency, mapping between layers.
          For a CRUD admin screen over a few tables, that is ceremony without payoff.
` }
    ]
  },

  'hexagonal-architecture': {
    details: [
      "Hexagonal architecture, also called Ports and Adapters, was introduced by Alistair Cockburn in 2005. The application core sits in the middle and interacts with the outside world only through **ports**, interfaces defined by the core. **Adapters** connect those ports to specific technologies. The core can then be driven by an HTTP API, a message queue, a CLI or a test in exactly the same way, and can use a real database or an in-memory fake without knowing the difference.",
      "### Two kinds of ports",
      "**Driving (primary) ports** describe how the outside world uses the application: use-case interfaces such as `IPlaceOrders`, called by driving adapters like an HTTP endpoint, a message consumer, a scheduled job or a test. **Driven (secondary) ports** describe what the application needs from the outside world: `IOrderStore`, `IStock`, `INotifier`, implemented by driven adapters for PostgreSQL, a warehouse API or an email service. The asymmetry, things that call us versus things we call, is the useful insight.",
      "### Why a hexagon",
      "The hexagon has no special meaning. Cockburn drew one simply to have enough sides to show several ports and adapters around the core without implying a top-to-bottom layering. An application has as many ports as it needs.",
      "### In practice",
      "Swapping adapters is the everyday benefit: in-memory adapters for fast tests and demos, real adapters in production, and a new channel (say, a partner API) as a new driving adapter that calls the same port. Hexagonal, Onion and Clean architectures share the same core rule, that dependencies point inward towards the business logic, and differ mainly in vocabulary and in how they describe the inside of the core."
    ],
    examples: [
      c`
// Driving (primary) port: how the outside world uses the application
public interface IPlaceOrders
{
    Task<PlaceOrderResult> PlaceAsync(PlaceOrderRequest request, CancellationToken ct);
}

// Driving adapters: an HTTP endpoint, a message consumer and a test all use the same port
app.MapPost("/api/orders", (PlaceOrderRequest request, IPlaceOrders orders, CancellationToken ct) =>
    orders.PlaceAsync(request, ct));

public sealed class PhoneOrderConsumer(IPlaceOrders orders) : IConsumer<PhoneOrderReceived>
{
    public Task Consume(ConsumeContext<PhoneOrderReceived> context) =>
        orders.PlaceAsync(context.Message.ToRequest(), context.CancellationToken);
}

[Fact]
public async Task Placing_an_order_reserves_stock()
{
    var stock = new InMemoryStock(("BEANS-1KG", 10));
    IPlaceOrders orders = new OrderService(new InMemoryOrderStore(), stock, new RecordingNotifier());

    await orders.PlaceAsync(new PlaceOrderRequest("cus_381", [new("BEANS-1KG", 2)]), CancellationToken.None);

    Assert.Equal(8, stock.Available("BEANS-1KG"));
}
`,
      c`
// Driven (secondary) ports: what the application needs from the outside world
public interface IOrderStore { Task SaveAsync(Order order, CancellationToken ct); }
public interface IStock { Task<bool> TryReserveAsync(string sku, int quantity, CancellationToken ct); }
public interface INotifier { Task OrderConfirmedAsync(Order order, CancellationToken ct); }

// The core implements the driving port using only driven ports
public sealed class OrderService(IOrderStore store, IStock stock, INotifier notifier) : IPlaceOrders
{
    public async Task<PlaceOrderResult> PlaceAsync(PlaceOrderRequest request, CancellationToken ct)
    {
        foreach (var line in request.Lines)
            if (!await stock.TryReserveAsync(line.Sku, line.Quantity, ct))
                return PlaceOrderResult.OutOfStock(line.Sku);

        var order = Order.Create(request.CustomerId, request.Lines);
        await store.SaveAsync(order, ct);
        await notifier.OrderConfirmedAsync(order, ct);
        return PlaceOrderResult.Placed(order.Id);
    }
}
// Driven adapters: PostgresOrderStore, WarehouseApiStock, EmailNotifier (and in-memory versions).
`,
      { lang: 'text', src: c`
          HTTP API           CLI           message consumer
               \              |              /
                \             |             /            driving side (they call us)
            +--------------------------------------+
            |           application core            |
            |  driving port:  IPlaceOrders          |
            |  driven ports:  IOrderStore, IStock,  |
            |                 INotifier             |
            +--------------------------------------+
                /             |             \            driven side (we call them)
               /              |              \
        PostgreSQL      warehouse API      email / SMS

Cockburn drew a hexagon only to leave room for several ports on each side.
Six means nothing: an application has as many ports as it needs.
` },
      c`
if (builder.Environment.IsEnvironment("Demo"))
{
    // Same core, in-memory adapters: a sales demo runs with no database or warehouse system
    builder.Services.AddSingleton<IOrderStore, InMemoryOrderStore>();
    builder.Services.AddSingleton<IStock>(new InMemoryStock(("BEANS-1KG", 100), ("FILTER-100", 40)));
    builder.Services.AddSingleton<INotifier, ConsoleNotifier>();
}
else
{
    builder.Services.AddScoped<IOrderStore, PostgresOrderStore>();
    builder.Services.AddHttpClient<IStock, WarehouseApiStock>();
    builder.Services.AddScoped<INotifier, EmailNotifier>();
}
builder.Services.AddScoped<IPlaceOrders, OrderService>();     // the core never changes
`,
      { lang: 'text', src: c`
Concept                   Hexagonal                  Onion                        Clean
The business core         the application            domain model + services      entities + use cases
Ways in                   driving / primary ports    application services         use cases (interactors)
Interfaces it needs       driven / secondary ports   interfaces in inner rings    gateways in the application layer
Technology code           adapters                   the outer ring               frameworks and drivers

The shared rule: dependencies point inward, towards the business logic.
` }
    ]
  },

  'onion-architecture': {
    details: [
      "Onion architecture, described by Jeffrey Palermo in 2008, pictures an application as concentric rings around a domain model. Like Hexagonal and Clean architecture, it addresses the main weakness of traditional layering, business logic depending on data access, by making every dependency point toward the centre.",
      "### The rings",
      "From the inside out: the **Domain Model** (entities and value objects carrying business state and behaviour), **Domain Services** (business logic that spans several entities or needs abstractions such as exchange rates), **Application Services** (use cases that orchestrate the domain), and the outer ring of **Infrastructure, UI and Tests**. Code in a ring may depend on rings inside it, never on rings outside it.",
      "### Interfaces inward, implementations outward",
      "When an inner ring needs something only the outside can provide, such as persistence, exchange rates or email, it declares an interface where it is used, and the outer ring implements it. A domain service that converts prices declares `IExchangeRates`; an infrastructure class calls the central bank's API and caches the results. The dependency arrow points from infrastructure to the domain.",
      "### Relationship to Clean Architecture",
      "In practice, Onion and Clean Architecture produce almost identical solutions. Onion puts particular emphasis on a rich domain model at the very centre and treats all infrastructure, including the database, as a replaceable detail at the edge. Architecture tests are a practical way to keep the rings honest as the codebase grows."
    ],
    examples: [
      { name: 'Rings', lang: 'text', src: c`
        +--------------------------------------------------------+
        |  Infrastructure (EF Core, HTTP clients)   UI   Tests   |   outer ring
        |    +----------------------------------------------+    |
        |    |  Application services (use cases)            |    |
        |    |    +------------------------------------+    |    |
        |    |    |  Domain services                   |    |    |
        |    |    |    +--------------------------+    |    |    |
        |    |    |    |  Domain model            |    |    |    |   the core
        |    |    |    |  Order, Money, Shipment  |    |    |    |
        |    |    |    +--------------------------+    |    |    |
        |    |    +------------------------------------+    |    |
        |    +----------------------------------------------+    |
        +--------------------------------------------------------+

Every dependency points inward: an inner ring never knows about an outer one.
` },
      c`
// Shop.Domain/Services: the interface the domain needs, declared where it is used
public interface IExchangeRates
{
    Task<decimal> RateAsync(string from, string to, CancellationToken ct);
}

public sealed class PriceConverter(IExchangeRates rates)          // a domain service
{
    public async Task<Money> ConvertAsync(Money price, string targetCurrency, CancellationToken ct)
    {
        if (price.Currency == targetCurrency) return price;
        decimal rate = await rates.RateAsync(price.Currency, targetCurrency, ct);
        return new Money(Math.Round(price.Amount * rate, 2), targetCurrency);
    }
}

// Shop.Infrastructure/Rates: the outer ring implements it, with HTTP and caching details
public sealed class CentralBankExchangeRates(HttpClient http, HybridCache cache) : IExchangeRates { /* ... */ }
`,
      c`
// The domain model at the very centre: rich entities and value objects
public sealed class Shipment
{
    public ShipmentId Id { get; private set; }
    public ShipmentStatus Status { get; private set; }

    public void Dispatch(Carrier carrier, string trackingNumber, DateTimeOffset at)
    {
        if (Status != ShipmentStatus.Packed) throw new DomainException("Only packed shipments can be dispatched");
        Status = ShipmentStatus.InTransit;
        /* ... */
    }
}

// Domain services in the next ring: logic that spans several domain objects
public sealed class ShippingCostPolicy
{
    public Money CostFor(Order order, Carrier carrier, Parcel parcel) { /* ... */ }
}
// Clean Architecture says much the same with "entities" and "use cases"; the difference is vocabulary.
`,
      c`
// Infrastructure is the outer ring: EF Core today, something else tomorrow,
// without touching the domain or application rings
builder.Services.AddScoped<IOrderRepository, EfOrderRepository>();   // or MartenOrderRepository...

// An architecture test keeps the rule honest as the team and codebase grow
[Fact]
public void Domain_does_not_depend_on_infrastructure_or_ef_core()
{
    var result = Types.InAssembly(typeof(Order).Assembly)
        .ShouldNot().HaveDependencyOnAny("Shop.Infrastructure", "Microsoft.EntityFrameworkCore")
        .GetResult();

    Assert.True(result.IsSuccessful, string.Join(", ", result.FailingTypeNames ?? []));
}
`
    ]
  },

  'vertical-slice-architecture': {
    details: [
      "Vertical Slice Architecture organises code around features (use cases) instead of technical layers. Each slice, such as 'place order', 'cancel order' or 'monthly sales report', contains everything it needs: the request, validation, handler, data access and endpoint, often in a single file or folder. The guiding idea, as Jimmy Bogard put it, is to minimise coupling between slices and maximise coupling within a slice.",
      "### Each slice chooses its own approach",
      "Because slices are independent, each can use the simplest approach that fits. Placing an order may use a rich domain model with EF Core and validation; a sales report may be a single SQL query with Dapper; editing suppliers may be plain CRUD on the `DbContext`. Nobody has to route a report through repositories and domain services built for complex writes.",
      "### Low coupling between features",
      "Changing 'cancel order' touches the cancel-order slice and perhaps the domain model, nothing else. Shared code is extracted only when real duplication proves that something is truly common, rather than up front 'just in case'. The approach pairs naturally with Minimal APIs (each slice maps its own endpoint) and CQRS (one slice per command or query).",
      "### The main risk",
      "Business rules can end up duplicated across slices and drift apart, for instance two slices that both decide when an order can be cancelled, with slightly different conditions. The remedy is to push rules that apply across slices into the domain model, so slices stay thin and rules live in one place. Vertical slices and a rich domain model work well together."
    ],
    examples: [
      c`
// Features/Reports/MonthlySales.cs: no domain model, just the query this screen needs
public static class MonthlySales
{
    public sealed record Row(string Sku, long Units, decimal Revenue);

    public static void Map(IEndpointRouteBuilder app) =>
        app.MapGet("/api/reports/monthly-sales/{year:int}/{month:int}", async (int year, int month, NpgsqlDataSource db) =>
        {
            var start = new DateTime(year, month, 1, 0, 0, 0, DateTimeKind.Utc);
            await using var connection = await db.OpenConnectionAsync();
            return await connection.QueryAsync<Row>("""
                SELECT l.sku, SUM(l.quantity) AS units, SUM(l.quantity * l.unit_price) AS revenue
                FROM order_lines l JOIN orders o ON o.id = l.order_id
                WHERE o.placed_at >= @start AND o.placed_at < @end
                GROUP BY l.sku
                ORDER BY revenue DESC
                """, new { start, end = start.AddMonths(1) });
        });
}
// Meanwhile Features/Orders/PlaceOrder.cs uses a rich domain model with EF Core,
// and Features/Admin/Suppliers.cs is plain CRUD on the DbContext.
`,
      { lang: 'text', src: c`
Features/
  Orders/
    PlaceOrder.cs          request, validation, handler, endpoint: everything for one use case
    CancelOrder.cs
    GetOrderDetails.cs
  Returns/
    RequestReturn.cs
    ApproveReturn.cs
  Reports/
    MonthlySales.cs
Domain/                    extracted only once duplication proved it: Order, Money, ReturnPolicy

Changing "cancel order" touches CancelOrder.cs (and perhaps Order); other slices are untouched.
` },
      { name: 'Features/Orders/CancelOrder.cs', src: c`
public static class CancelOrder
{
    public sealed record Request(string Reason);

    public static void Map(IEndpointRouteBuilder app) =>
        app.MapPost("/api/orders/{id:guid}/cancel", async (Guid id, Request request, ShopDb db,
            TimeProvider clock, CancellationToken ct) =>
        {
            var order = await db.Orders.SingleOrDefaultAsync(o => o.Id == id, ct);
            if (order is null) return Results.NotFound();

            var result = order.Cancel(request.Reason, clock.GetUtcNow());
            if (result != CancelResult.Cancelled) return Results.Conflict(result.ToString());

            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        });
}
// One command, one file, one endpoint: a natural fit for Minimal APIs and CQRS.
` },
      c`
// Duplicated in two slices, and already drifting apart
// Features/Orders/CancelOrder.cs
if (order.Status is OrderStatus.Shipped or OrderStatus.Delivered) return Results.Conflict("Too late to cancel");
// Features/Support/CancelOnBehalfOfCustomer.cs
if (order.Status == OrderStatus.Shipped) return Results.Conflict("Too late to cancel");   // forgot Delivered

// Push the rule into the domain model, and let both slices call it
public CancelResult Cancel(string reason, DateTimeOffset now)
{
    if (Status is OrderStatus.Shipped or OrderStatus.Delivered) return CancelResult.TooLate;
    Status = OrderStatus.Cancelled;
    CancelledAt = now;
    CancellationReason = reason;
    return CancelResult.Cancelled;
}
`,
      c`
// "Minimise coupling between slices, and maximise coupling within a slice" (Jimmy Bogard)
// Program.cs simply maps every slice
var app = builder.Build();

PlaceOrder.Map(app);
CancelOrder.Map(app);
GetOrderDetails.Map(app);
RequestReturn.Map(app);
MonthlySales.Map(app);

app.Run();
// Libraries can take over the wiring if you prefer: MediatR, Carter, FastEndpoints or Wolverine.
`
    ]
  },

  'modular-monolith': {
    details: [
      "A modular monolith is a single deployable application divided into modules with strong, enforced boundaries, typically one per business capability: Catalog, Ordering, Inventory, Payments, Shipping. It aims to combine the operational simplicity of a monolith (one build, one deployment, in-process calls, one database server) with the independence that microservices promise.",
      "### Boundaries that hold",
      "Modules talk to each other only through public contracts: small interfaces, DTOs and in-process messages or events. They never query each other's tables or use each other's internal classes. Each module owns its data, with its own `DbContext`, its own database schema and its own migrations, even when everything lives on one database server. Without this discipline, a 'modular' monolith decays into a big ball of mud.",
      "### Enforcing it",
      "Make module internals `internal`, expose a contracts project or namespace, split modules into separate projects so references are explicit, and add architecture tests that fail when one module touches another's internals. Code review alone does not hold a boundary for long; the build should.",
      "### A good default",
      "For most new systems, a modular monolith is the best starting point. Teams avoid the cost of distributed systems (network failures, distributed data, deployment orchestration, tracing across services) while the domain is still being understood and boundaries are still moving. A well-bounded module, with no shared tables and contracts already shaped like messages, can later be extracted into a microservice when there is a concrete reason: a different scaling profile, an independent team or a different release cadence."
    ],
    examples: [
      c`
// Shop.Inventory.Contracts: the only part of Inventory that other modules may reference
public interface IInventoryModule
{
    Task<bool> TryReserveAsync(Guid orderId, IReadOnlyList<StockRequest> lines, CancellationToken ct);
    Task ReleaseAsync(Guid orderId, CancellationToken ct);
}
public sealed record StockRequest(string Sku, int Quantity);
public sealed record StockDepleted(string Sku);          // an in-process event other modules can handle

// Shop.Ordering uses the contract, never Inventory's DbContext or tables
public sealed class PlaceOrderHandler(OrderingDb db, IInventoryModule inventory)
{
    public async Task<PlaceOrderResult> HandleAsync(Cart cart, CancellationToken ct)
    {
        var order = Order.FromCart(cart);
        if (!await inventory.TryReserveAsync(order.Id.Value, order.ToStockRequests(), ct))
            return PlaceOrderResult.OutOfStock;
        db.Orders.Add(order);
        await db.SaveChangesAsync(ct);
        return PlaceOrderResult.Placed(order.Id);
    }
}
// Not allowed: SELECT ... FROM inventory.stock_levels from inside the Ordering module.
`,
      c`
// Each module has its own DbContext, schema and migration history
internal sealed class OrderingDb(DbContextOptions<OrderingDb> options) : DbContext(options)
{
    protected override void OnModelCreating(ModelBuilder model)
    {
        model.HasDefaultSchema("ordering");                    // ordering.orders, ordering.order_lines
        model.ApplyConfigurationsFromAssembly(typeof(OrderingDb).Assembly);
    }
}

internal sealed class InventoryDb(DbContextOptions<InventoryDb> options) : DbContext(options)
{
    protected override void OnModelCreating(ModelBuilder model) => model.HasDefaultSchema("inventory");
}

// One database server, separate schemas and separate migration history tables
services.AddDbContext<OrderingDb>(o => o.UseNpgsql(connectionString,
    npgsql => npgsql.MigrationsHistoryTable("__EFMigrationsHistory", "ordering")));
`,
      { name: 'Module.cs', src: c`
// Inside the module: internal by default, public only for the contract and the registration
internal sealed class StockLevel { /* ... */ }
internal sealed class ReservationService(InventoryDb db) : IInventoryModule { /* ... */ }

public static class InventoryModule
{
    public static IServiceCollection AddInventoryModule(this IServiceCollection services, IConfiguration config)
    {
        services.AddDbContext<InventoryDb>(o => o.UseNpgsql(config.GetConnectionString("Shop")));
        services.AddScoped<IInventoryModule, ReservationService>();
        return services;
    }
}

// Architecture test: Ordering may use the contracts, never Inventory's implementation
[Fact]
public void Ordering_does_not_depend_on_inventory_internals()
{
    var result = Types.InAssembly(typeof(PlaceOrderHandler).Assembly)
        .ShouldNot().HaveDependencyOn("Shop.Inventory.Internal")
        .GetResult();
    Assert.True(result.IsSuccessful, string.Join(", ", result.FailingTypeNames ?? []));
}
` },
      c`
// Today: the contract is implemented in-process
builder.Services.AddScoped<IInventoryModule, ReservationService>();

// Later, if Inventory needs to scale or release on its own: same contract, now over HTTP.
// Ordering does not change, because it only ever depended on IInventoryModule.
builder.Services.AddHttpClient<IInventoryModule, InventoryApiClient>(c =>
    c.BaseAddress = new Uri("https://inventory.internal"));

// What makes the extraction cheap: no shared tables, no shared transactions,
// and contracts that were already shaped like messages.
`,
      { name: 'Structure', lang: 'text', src: c`
A new online shop, one team of six developers:

  Microservices from day one   network calls, distributed data, eight pipelines, tracing across
                               services, and boundaries guessed before the domain is understood
  Unstructured monolith        quick to start, increasingly painful to change after two years
  Modular monolith             one deployable and one database server, with real module boundaries:
                               Catalog, Ordering, Inventory, Payments, Shipping

Start modular. Extract a module into a service only when a concrete need appears:
a different scaling profile, an independent team, or a different release cadence.
` }
    ]
  },

  'ddd-strategic': {
    details: [
      "Domain-Driven Design, introduced by Eric Evans in 2003, has a tactical side (entities, value objects, aggregates) and a strategic side. Strategic design is about understanding the business, dividing a large domain into manageable parts, deciding where to invest, and managing the relationships between models and teams. It matters more than the tactical patterns, and it applies even to systems that never use them.",
      "### Ubiquitous language and bounded contexts",
      "The **ubiquitous language** is a shared vocabulary that developers and domain experts use in conversation, documentation and code alike. When the warehouse lead says 'short pick', there should be a `MarkShortPicked` method, not `ProcessItem(..., flag: true)`. Language is only consistent within a boundary: a **bounded context** is the boundary within which one model and its language apply. 'Product' means rich descriptions and photos in the catalog, bins and reorder points in inventory, and weight and dimensions in shipping; forcing one shared `Product` class on all of them serves everyone badly. Bounded contexts are natural units for modules, teams and services.",
      "### Subdomains and investment",
      "The business domain splits into **subdomains**. The **core** subdomain is what makes the business different, such as a subscription engine or recommendation model for a specialty coffee shop: build it carefully with your best people. **Supporting** subdomains are necessary and specific but not differentiating: build them simply. **Generic** subdomains are solved problems, such as payments, identity, email and accounting: buy or use off-the-shelf services.",
      "### Context maps and anti-corruption layers",
      "A **context map** describes how bounded contexts relate: customer/supplier (the downstream team's needs shape the upstream API), conformist (adopting an upstream model you cannot influence), shared kernel (a small model shared by agreement), published language (a documented exchange format such as versioned events) and anti-corruption layer. An **anti-corruption layer** translates an external or legacy model into your own at the boundary, so cryptic codes and foreign concepts do not leak into your domain."
    ],
    examples: [
      c`
// Code that speaks the warehouse team's language: they can read and review it
public sealed class PickList
{
    public void Allocate(BinLocation bin, Sku sku, int quantity) { /* ... */ }
    public void MarkShortPicked(Sku sku, int missingQuantity) { /* ... */ }
    public void CompletePicking(DateTimeOffset at) { /* ... */ }
}

// Developer-speak: nobody outside the team knows what this means
public sealed class ItemCollectionManager
{
    public void ProcessItem(int locationId, string code, int qty, bool flag) { /* ... */ }
}
// When the warehouse lead says "short pick", there should be a method called MarkShortPicked.
`,
      c`
// "Product" means different things in different bounded contexts, so each has its own model
namespace Shop.Catalog
{
    public sealed record Product(Sku Sku, string Title, string Description, decimal Price, IReadOnlyList<Uri> Photos);
}

namespace Shop.Inventory
{
    public sealed record StockItem(Sku Sku, int OnHand, int Reserved, string BinLocation, int ReorderPoint);
}

namespace Shop.Shipping
{
    public sealed record ShippableItem(Sku Sku, decimal WeightKg, decimal LengthCm, decimal WidthCm, decimal HeightCm, bool IsFragile);
}

// They share only an identifier (Sku). One giant Product class with all of these fields
// would couple three teams and serve each of them badly.
`,
      { lang: 'text', src: c`
A specialty coffee shop: where to invest

Core (the competitive advantage: build carefully, with your best people)
  - subscription engine: delivery rhythms, pause and skip, roast-date scheduling
  - taste-profile recommendations

Supporting (specific to the business, but not a differentiator: build simply)
  - supplier price imports, warehouse pick lists, returns handling

Generic (solved problems: buy or use off-the-shelf)
  - payments (a payment provider), sign-in (an identity provider), email delivery,
    accounting (an accounting package), site search (a hosted search service)
` },
      { lang: 'text', src: c`
Context map

  Catalog  --- customer/supplier --->  Ordering          Ordering's needs shape Catalog's API; they plan together
  Ordering --- published language -->  Shipping          a documented, versioned OrderShipped event schema
  Payments --- conformist ---------->  payment provider  we adopt the provider's model as is (no leverage to change it)
  Ordering --- anti-corruption ----->  legacy ERP        a translation layer keeps the ERP's model out of ours
  Catalog  <-- shared kernel ------->  Search            a tiny shared Sku and Money library, changed only by agreement
` },
      c`
// The legacy ERP's model: cryptic field names, single-letter codes, amounts as strings of cents
public sealed record ErpOrderRecord(string ORDNO, string CUSTNO, string STAT, string AMT_CENTS, string DLV_DT);

// Anti-corruption layer: translate at the boundary, so ERP concepts never leak into the domain
public sealed class ErpOrderTranslator
{
    public ImportedOrder ToDomain(ErpOrderRecord erp) => new(
        Reference: OrderReference.Parse(erp.ORDNO),
        CustomerId: new CustomerId(int.Parse(erp.CUSTNO)),
        Status: erp.STAT switch
        {
            "O" => OrderStatus.Placed,
            "S" => OrderStatus.Shipped,
            "X" => OrderStatus.Cancelled,
            var other => throw new ErpTranslationException($"Unknown ERP status code '{other}'")
        },
        Total: int.Parse(erp.AMT_CENTS) / 100m,
        DeliveredOn: erp.DLV_DT == "00000000" ? null : DateOnly.ParseExact(erp.DLV_DT, "yyyyMMdd"));
}
`
    ]
  },

  'ddd-entities-value-objects': {
    details: [
      "Domain-Driven Design distinguishes two kinds of domain objects. An **entity** has an identity that persists over time while its attributes change: a customer who moves house and changes name is still the same customer. A **value object** is defined entirely by its values and has no identity: two addresses with the same street, postcode, city and country are interchangeable.",
      "### Equality and validity",
      "Entities compare by identifier; value objects compare by all of their values. Value objects should be immutable and validate themselves on construction, so an invalid `EmailAddress`, a negative `Money` amount or a date range ending before it starts simply cannot exist. Once created, a value object can be passed anywhere without re-checking, which removes a large amount of defensive code. (One C# caveat: `default` for a struct bypasses its constructor, so prefer classes or records for value objects that must never be in an unvalidated state, or guard against `default`.)",
      "### Behaviour belongs on value objects",
      "Value objects are not just validated data; they are the natural home for logic about those values. `Money` knows how to add amounts and refuses to mix currencies; `DateRange` knows whether it overlaps another range or contains a day. This logic would otherwise be repeated, with small variations, across services and handlers.",
      "### In C# and EF Core",
      "Records and record structs are a natural fit: value equality, immutability with `init` and positional syntax, and `with` for derived copies. EF Core maps value objects as **complex types** (EF Core 8+), stored in the owner's table columns, or as owned types, including JSON columns. Default to value objects: make something an entity only when you genuinely need to track it individually over time."
    ],
    examples: [
      c`
// Entity: identity matters. Still the same customer after changing name and address.
public sealed class Customer(CustomerId id)
{
    public CustomerId Id { get; } = id;
    public string Name { get; set; } = "";
    public Address? DefaultAddress { get; set; }

    public override bool Equals(object? obj) => obj is Customer other && other.Id == Id;
    public override int GetHashCode() => Id.GetHashCode();
}

// Value object: defined entirely by its values
public sealed record Address(string Street, string PostalCode, string City, string Country);

var a = new Address("Keizersgracht 1", "1015 CJ", "Amsterdam", "NL");
var b = new Address("Keizersgracht 1", "1015 CJ", "Amsterdam", "NL");
Console.WriteLine(a == b);     // True: two equal addresses are interchangeable
`,
      c`
public sealed record EmailAddress
{
    public string Value { get; }

    public EmailAddress(string value)
    {
        value = value.Trim();
        if (!MailAddress.TryCreate(value, out _))
            throw new ArgumentException($"'{value}' is not a valid email address", nameof(value));
        Value = value;
    }

    public override string ToString() => Value;
}

public sealed record Money
{
    public decimal Amount { get; }
    public string Currency { get; }

    public Money(decimal amount, string currency)
    {
        if (amount < 0) throw new ArgumentOutOfRangeException(nameof(amount), "Money cannot be negative");
        if (currency.Length != 3) throw new ArgumentException("Use an ISO 4217 code such as EUR", nameof(currency));
        (Amount, Currency) = (decimal.Round(amount, 2), currency.ToUpperInvariant());
    }

    public Money Add(Money other) =>
        other.Currency == Currency
            ? new Money(Amount + other.Amount, Currency)
            : throw new InvalidOperationException($"Cannot add {other.Currency} to {Currency}");
}
// Once constructed, an EmailAddress or Money is valid wherever it travels: no re-checking.
`,
      c`
public sealed record DateRange
{
    public DateOnly Start { get; }
    public DateOnly End { get; }

    public DateRange(DateOnly start, DateOnly end)
    {
        if (end < start) throw new ArgumentException("A range cannot end before it starts");
        (Start, End) = (start, end);
    }

    public bool Overlaps(DateRange other) => Start <= other.End && other.Start <= End;
    public bool Contains(DateOnly day) => day >= Start && day <= End;
    public int Days => End.DayNumber - Start.DayNumber + 1;
}

// Promotions, delivery holidays and subscription pauses all reuse the same tested logic
var christmasPromotion = new DateRange(new(2026, 12, 1), new(2026, 12, 26));
var warehouseClosed = new DateRange(new(2026, 12, 24), new(2027, 1, 2));
Console.WriteLine(christmasPromotion.Overlaps(warehouseClosed));   // True
Console.WriteLine(warehouseClosed.Days);                            // 10
`,
      c`
public sealed record Address(string Street, string PostalCode, string City, string Country);

public sealed class Order
{
    public OrderId Id { get; private set; }
    public required Address ShippingAddress { get; set; }
    public required Address BillingAddress { get; set; }
}

modelBuilder.Entity<Order>(b =>
{
    b.ComplexProperty(o => o.ShippingAddress);    // columns ShippingAddress_Street, ShippingAddress_City ...
    b.ComplexProperty(o => o.BillingAddress);
});
// EF Core 8+ complex types: no key, stored in the order's row, compared by value.
// Changing an address means assigning a new Address, not editing the old one.
`,
      c`
// Ask: must we track THIS particular thing over time? If yes, entity; otherwise value object.

// Entity: a subscription is paused, resumed and cancelled over months; we must know which one
public sealed class Subscription
{
    public SubscriptionId Id { get; private set; }
    public DeliverySchedule Schedule { get; private set; } = new(DayOfWeek.Monday, EveryWeeks: 2);
    public GrindPreference Grind { get; private set; } = new("filter");

    public void ChangeSchedule(DeliverySchedule schedule) => Schedule = schedule;   // replace the value
}

// Value objects: replaced as a whole, never edited in place
public sealed record DeliverySchedule(DayOfWeek Day, int EveryWeeks);
public sealed record GrindPreference(string Method);     // "espresso", "filter", "whole bean"

// Making DeliverySchedule an entity would add an id, a table and a lifecycle for no benefit.
`
    ]
  },

  'ddd-aggregates': {
    details: [
      "An aggregate is a cluster of domain objects treated as a single unit for data changes, with one entity as its **aggregate root**. An order with its lines and shipping details is a typical aggregate: the order is the root, and lines exist only as part of it. The aggregate's boundary is a consistency boundary: every rule (invariant) inside it holds whenever a transaction completes.",
      "### Access through the root",
      "Code outside the aggregate holds references only to the root and changes the aggregate only through the root's methods. Lines are exposed read-only; quantities change through `order.ChangeQuantity(...)`, which checks that the order is still editable and keeps totals consistent. If outside code could modify a line directly, nothing could stop someone changing a shipped order.",
      "### Size and references",
      "Design aggregates around invariants that must be consistent **immediately**, and keep them small. 'An order's total equals the sum of its lines' belongs inside the order. 'A customer has at most three unpaid orders' does not require putting every order inside the customer, which would load thousands of orders and make concurrent checkouts conflict; it can be checked by a use case and tolerated briefly under race conditions. Aggregates refer to other aggregates **by identifier**, not by object reference, so loading one never drags in another, and they can live in different modules or databases.",
      "### Transactions and persistence",
      "A transaction should modify one aggregate. When a business process affects several (placing an order reserves stock and awards loyalty points), the first aggregate raises a domain event and others react in their own transactions, accepting eventual consistency and handling failures with compensating actions. Repositories load and save whole aggregates, never fragments, so invariants can always be checked. In EF Core, owned entity types (`OwnsMany`) make the boundary explicit in the mapping."
    ],
    examples: [
      c`
public sealed class Order                                    // aggregate root
{
    private readonly List<OrderLine> _lines = [];
    public OrderStatus Status { get; private set; } = OrderStatus.Draft;
    public IReadOnlyList<OrderLine> Lines => _lines;          // read-only to outside code

    public void ChangeQuantity(string sku, int quantity)
    {
        if (Status != OrderStatus.Draft) throw new DomainException("Only draft orders can be changed");
        var line = _lines.Single(l => l.Sku == sku);
        if (quantity == 0) _lines.Remove(line);
        else line.SetQuantity(quantity);
    }
}

public sealed class OrderLine
{
    public string Sku { get; private set; }
    public int Quantity { get; private set; }
    public OrderLine(string sku, int quantity) => (Sku, Quantity) = (sku, quantity);
    internal void SetQuantity(int quantity) => Quantity = quantity;    // only the root calls this
}
// Outside code cannot do order.Lines[0].Quantity = 99 on a shipped order.
`,
      c`
// Too big: the customer contains every order ever placed. Loading a customer loads 3,000 orders,
// and two checkouts by the same customer at the same time conflict on one aggregate.
public sealed class CustomerWithOrders
{
    public List<Order> Orders { get; } = [];
}

// Right-sized: the boundary is what must be consistent IMMEDIATELY
//   "an order's total equals the sum of its lines"   -> inside Order
//   "at most 3 unpaid orders per customer"           -> checked by the place-order use case;
//                                                       a rare 4th under a race is acceptable
public sealed class Order { /* lines, totals, status */ }
public sealed class Customer { /* name, addresses, loyalty tier */ }
`,
      c`
public sealed class Order
{
    public CustomerId CustomerId { get; private set; }        // not: public Customer Customer
    private readonly List<OrderLine> _lines = [];
    public IReadOnlyList<OrderLine> Lines => _lines;
}

// Lines keep a product id and a copy of what was true at purchase time, not a Product reference
public sealed record OrderLine(ProductId ProductId, string ProductName, decimal UnitPrice, int Quantity);

// Loading an order never drags in the customer or the catalog, aggregates can live in
// different modules or databases, and nobody can change a customer "through" an order.
`,
      c`
// Placing an order changes ONE aggregate, and records what happened
public void Place(DateTimeOffset now)
{
    Status = OrderStatus.Placed;
    _events.Add(new OrderPlaced(Id, CustomerId, _lines.Select(l => (l.ProductId, l.Quantity)).ToList(), now));
}

// Other aggregates react in their own transactions (eventual consistency)
public sealed class ReserveStockWhenOrderPlaced(IStockRepository stock, IUnitOfWork unitOfWork)
    : IDomainEventHandler<OrderPlaced>
{
    public async Task HandleAsync(OrderPlaced e, CancellationToken ct)
    {
        foreach (var (productId, quantity) in e.Lines)
            (await stock.GetAsync(productId, ct)).Reserve(e.OrderId, quantity);
        await unitOfWork.SaveChangesAsync(ct);
    }
}
// If a reservation fails, a compensating step (back-order or cancel) handles it.
`,
      c`
public sealed class EfOrderRepository(ShopDb db) : IOrderRepository
{
    // Always the complete aggregate: the root and its lines, so invariants can be checked
    public Task<Order?> GetAsync(OrderId id, CancellationToken ct) =>
        db.Orders.Include(o => o.Lines).SingleOrDefaultAsync(o => o.Id == id, ct);

    public void Add(Order order) => db.Orders.Add(order);    // lines are saved with it
}

// The boundary made explicit in the EF Core mapping: lines are owned by the order
modelBuilder.Entity<Order>().OwnsMany(o => o.Lines, line =>
{
    line.ToTable("order_lines");
    line.WithOwner().HasForeignKey("OrderId");
    line.HasKey("OrderId", nameof(OrderLine.Sku));     // one line per SKU within an order
});
// No repository returns lines on their own, and nothing saves part of an order.
`
    ]
  },

  'domain-events': {
    details: [
      "A domain event records something meaningful that happened in the domain: `OrderPlaced`, `PaymentCaptured`, `SubscriptionPaused`. Events let one part of the model announce a fact without knowing who cares about it, so side effects such as emails, loyalty points, read-model updates and integrations with other services can be added without changing the aggregate that raised the event.",
      "### Naming and content",
      "Name events in the past tense, using the ubiquitous language: they are facts, not requests. `PlaceOrder` is a command, `OrderRowUpdated` is a technical notice, and `OrderChanged` is too vague to act on. Keep events small and immutable, carrying identifiers and the facts that changed (old and new address, amount captured, when it happened). Handlers that need more data load it by id, so they see current state rather than a stale copy.",
      "### Raising and dispatching",
      "Aggregates record events in an internal list as part of their behaviour, and the unit of work dispatches them. Dispatching after `SaveChanges` succeeds guarantees handlers only react to committed changes; dispatching during the save, before commit, lets handlers write to the same transaction, which is how an outbox entry is stored atomically with the change. EF Core interceptors are a convenient place to implement either.",
      "### Domain events and integration events",
      "Domain events are internal to a bounded context and can change freely with the model. When other services need to know, publish an **integration event**: a separate, versioned contract with primitive types, written to an **outbox** table in the same transaction as the business change and relayed to the message broker afterwards. This keeps the internal model private and guarantees that a committed change is eventually published, and that nothing is published for a change that rolled back."
    ],
    examples: [
      c`
// Past tense, in the business's words: facts that have happened
public sealed record OrderPlaced(OrderId OrderId, CustomerId CustomerId, decimal Total, DateTimeOffset PlacedAt) : IDomainEvent;
public sealed record PaymentCaptured(OrderId OrderId, string PaymentReference, decimal Amount) : IDomainEvent;
public sealed record SubscriptionPaused(SubscriptionId SubscriptionId, DateOnly ResumesOn) : IDomainEvent;

// Not domain events:
//   PlaceOrder        a command (a request that may be refused)
//   OrderRowUpdated   a technical notice, not a business fact
//   OrderChanged      too vague for anyone to act on
`,
      c`
public abstract class AggregateRoot
{
    private readonly List<IDomainEvent> _events = [];
    public IReadOnlyList<IDomainEvent> DomainEvents => _events;
    protected void Raise(IDomainEvent domainEvent) => _events.Add(domainEvent);
    public void ClearDomainEvents() => _events.Clear();
}

// An EF Core interceptor dispatches events once the save has succeeded
public sealed class DispatchDomainEvents(IDomainEventDispatcher dispatcher) : SaveChangesInterceptor
{
    public override async ValueTask<int> SavedChangesAsync(
        SaveChangesCompletedEventData eventData, int result, CancellationToken ct = default)
    {
        var aggregates = eventData.Context!.ChangeTracker.Entries<AggregateRoot>()
            .Select(e => e.Entity)
            .Where(a => a.DomainEvents.Count > 0)
            .ToList();

        foreach (var aggregate in aggregates)
        {
            var events = aggregate.DomainEvents.ToList();
            aggregate.ClearDomainEvents();
            foreach (var domainEvent in events)
                await dispatcher.DispatchAsync(domainEvent, ct);
        }
        return result;
    }
}
`,
      c`
// Several independent reactions; Order knows none of them
public sealed class SendOrderConfirmation(IEmailSender email, ICustomerDirectory customers)
    : IDomainEventHandler<OrderPlaced>
{
    public async Task HandleAsync(OrderPlaced e, CancellationToken ct)
    {
        var customer = await customers.GetAsync(e.CustomerId, ct);
        await email.SendAsync(customer.Email, "Thanks for your order", $"Order total: {e.Total:0.00} EUR", ct);
    }
}

public sealed class AwardLoyaltyPoints(ILoyaltyAccounts accounts, IUnitOfWork unitOfWork)
    : IDomainEventHandler<OrderPlaced>
{
    public async Task HandleAsync(OrderPlaced e, CancellationToken ct)
    {
        var account = await accounts.GetAsync(e.CustomerId, ct);
        account.Award(points: (int)e.Total, reason: $"Order {e.OrderId}");
        await unitOfWork.SaveChangesAsync(ct);
    }
}

public sealed class UpdateDailySales(ReportingDb reporting) : IDomainEventHandler<OrderPlaced> { /* +1 row per day */ }
// Adding a reaction means adding a handler, not editing Order.
`,
      c`
// Domain event: internal, rich, free to change with the model
public sealed record OrderPlaced(OrderId OrderId, CustomerId CustomerId, decimal Total, DateTimeOffset PlacedAt) : IDomainEvent;

// Integration event: a public, versioned contract for other services, primitives only
public sealed record OrderPlacedV1(Guid OrderId, Guid CustomerId, decimal Total, string Currency, DateTimeOffset PlacedAt);

// Dispatched DURING the save (before commit), so the outbox row joins the same transaction
public sealed class PublishOrderPlaced(ShopDb db) : IDomainEventHandler<OrderPlaced>
{
    public Task HandleAsync(OrderPlaced e, CancellationToken ct)
    {
        db.OutboxMessages.Add(OutboxMessage.From(
            new OrderPlacedV1(e.OrderId.Value, e.CustomerId.Value, e.Total, "EUR", e.PlacedAt)));
        return Task.CompletedTask;
    }
}
// A relay process publishes unsent outbox rows to the broker: never lost, never sent for a rollback.
`,
      c`
// Too much: the whole aggregate, mutable, inside the event
public sealed class OrderUpdatedEvent
{
    public Order Order { get; set; } = null!;     // stale by the time a handler runs, and huge when serialised
}

// Small and immutable: identifiers and exactly the facts that changed
public sealed record ShippingAddressChanged(
    OrderId OrderId, Address OldAddress, Address NewAddress, DateTimeOffset ChangedAt) : IDomainEvent;

// A handler that needs more (say, the carrier booking) loads it by OrderId, seeing current data.
`
    ]
  },

  'cqrs': {
    details: [
      "Command Query Responsibility Segregation (CQRS), named by Greg Young, separates operations that change state (**commands**) from operations that read state (**queries**). The write side is optimised for enforcing business rules; the read side is optimised for answering the questions screens and reports ask. The two sides can share a database or be completely separate.",
      "### Commands and queries",
      "A command expresses intent (`PlaceOrder`, `CancelSubscription`), goes through validation and the domain model, may be rejected, and returns little: success or failure, perhaps a new id. A query returns a DTO shaped for one screen and never changes state. Separating them stops read concerns (joins, projections, paging, denormalised fields) from distorting the domain model, and stops write concerns (invariants, aggregates) from slowing down reads.",
      "### Simple CQRS",
      "Most applications need only the simple form: one database, EF Core loading aggregates for commands, and queries using `AsNoTracking` projections, Dapper or SQL views for exactly the columns a screen needs. Commands and queries are separate classes or handlers, which also fits vertical slices and mediator libraries. This already delivers most of the benefit with no extra infrastructure.",
      "### Advanced CQRS and event sourcing",
      "The advanced form keeps separate read stores, such as a search index, a document database or denormalised tables, updated from events published by the write side. Reads become fast and independently scalable, at the cost of **eventual consistency**: a change may take a moment to appear. CQRS is often mentioned together with event sourcing, and they combine well, but they are independent: CQRS works with an ordinary relational write model, and event sourcing can be used without separate read stores."
    ],
    examples: [
      c`
public sealed record PlaceOrder(Guid CartId, string PaymentToken);        // intent, in the imperative

public sealed class PlaceOrderHandler(ShopDb db, IPaymentGateway payments, TimeProvider clock)
{
    public async Task<Guid> HandleAsync(PlaceOrder command, CancellationToken ct)
    {
        var cart = await db.Carts.Include(c => c.Lines).SingleAsync(c => c.Id == command.CartId, ct);
        var order = Order.FromCart(cart, clock.GetUtcNow());                // rules enforced by the domain
        await payments.AuthorizeAsync(order.Total, command.PaymentToken, ct);

        db.Orders.Add(order);
        await db.SaveChangesAsync(ct);
        return order.Id.Value;                                              // returns little: the new id
    }
}
`,
      c`
// A query shaped for one screen ("My orders"); it never changes state
public sealed record GetOrderHistory(Guid CustomerId, int Page);
public sealed record OrderHistoryRow(string Reference, DateTimeOffset PlacedAt, string Status, decimal Total, int ItemCount);

public sealed class GetOrderHistoryHandler(ShopDb db)
{
    public async Task<IReadOnlyList<OrderHistoryRow>> HandleAsync(GetOrderHistory query, CancellationToken ct)
    {
        var customerId = new CustomerId(query.CustomerId);
        return await db.Orders.AsNoTracking()
            .Where(o => o.CustomerId == customerId)
            .OrderByDescending(o => o.PlacedAt)
            .Skip((query.Page - 1) * 20).Take(20)
            .Select(o => new OrderHistoryRow(o.Reference, o.PlacedAt, o.Status.ToString(), o.Total, o.Lines.Count))
            .ToListAsync(ct);
    }
}
`,
      c`
// Simple CQRS: the same database. EF Core for commands (above), Dapper for a heavy dashboard query.
public sealed record DashboardDto(long OrdersToday, decimal RevenueToday, long AwaitingShipment);

public sealed class GetDashboardHandler(NpgsqlDataSource db)
{
    public async Task<DashboardDto> HandleAsync(CancellationToken ct)
    {
        await using var connection = await db.OpenConnectionAsync(ct);
        return await connection.QuerySingleAsync<DashboardDto>("""
            SELECT count(*) FILTER (WHERE placed_at >= current_date)                AS OrdersToday,
                   coalesce(sum(total) FILTER (WHERE placed_at >= current_date), 0) AS RevenueToday,
                   count(*) FILTER (WHERE status = 'Paid')                          AS AwaitingShipment
            FROM orders
            """);
    }
}
`,
      c`
// Advanced CQRS: a separate read store (a search index) updated from events
public sealed class ProductSearchProjection(IProductSearchIndex search) :
    IEventHandler<ProductPublished>, IEventHandler<PriceChanged>, IEventHandler<StockLevelChanged>
{
    public Task HandleAsync(ProductPublished e, CancellationToken ct) =>
        search.UpsertAsync(new ProductDocument(e.Sku, e.Title, e.Price, InStock: false), ct);

    public Task HandleAsync(PriceChanged e, CancellationToken ct) =>
        search.UpdatePriceAsync(e.Sku, e.NewPrice, ct);

    public Task HandleAsync(StockLevelChanged e, CancellationToken ct) =>
        search.UpdateAvailabilityAsync(e.Sku, inStock: e.OnHand > 0, ct);
}
// A price change may take a second or two to appear in search results: eventual consistency,
// accepted in exchange for fast reads that scale independently of the write database.
`,
      { lang: 'text', src: c`
                         Writes are stored as          Reads are served from
Plain CRUD               current rows                  the same rows, same code
Simple CQRS              current rows                  the same database, separate query code
Advanced CQRS            current rows                  separate read stores updated from events
Event sourcing           an append-only event log      the log, replayed (or snapshots)
Event sourcing + CQRS    an append-only event log      read models built from events (the usual pairing)

CQRS separates reading from writing; event sourcing changes how writes are stored.
Either one can be used without the other.
` }
    ]
  },

  'event-sourcing': {
    details: [
      "Event sourcing stores the state of an entity as the sequence of events that happened to it, instead of storing only its current state. A store credit account is not a row with a balance; it is a stream: account opened, credit issued, credit spent, credit expired. The current balance is derived by replaying the stream, and the stream is the source of truth.",
      "### What it gives you",
      "A complete, trustworthy history comes for free: every change is recorded with what happened and when, which suits domains where auditing and explaining matter, such as financial ledgers, credits and vouchers, insurance claims, logistics and compliance. You can answer 'how did we get here?', rebuild state as of any point in time, and create new read models later from the full history.",
      "### How it works",
      "An aggregate handles a command by validating it against its current state and emitting new events; it never mutates state directly. State changes happen only in **apply** methods, which update fields from an event, and the same methods rebuild state when the stream is replayed. **Projections** consume events to build query models (a balance summary, a list of expiring credits), usually asynchronously, so reads are eventually consistent. For long streams, **snapshots** store state at a point so loading replays only later events, and because stored events are immutable, schema changes are handled by **upcasting** old event versions into the current shape when they are read.",
      "### Tooling and cost",
      "In .NET, **Marten** turns PostgreSQL into an event store and document database with projections and snapshots, and **KurrentDB** (formerly EventStoreDB) is a dedicated event database; Azure Cosmos DB's change feed is another basis. Event sourcing adds real complexity: modelling events well, versioning them, eventual consistency, projection rebuilds, and a different way of thinking for the team. Use it where history is a business requirement, not as a default persistence strategy."
    ],
    examples: [
      { lang: 'text', src: c`
Stream: store-credit-cus_381

  #1  AccountOpened   { customerId: "cus_381" }                       2026-03-02
  #2  CreditIssued    { amount: 25.00, reason: "late delivery" }      2026-05-14
  #3  CreditSpent     { amount: 18.90, orderId: "ord_1042" }          2026-06-01
  #4  CreditIssued    { amount: 10.00, reason: "goodwill" }           2026-11-20
  #5  CreditExpired   { amount: 6.10 }                                2026-12-01

Balance = 25.00 - 18.90 + 10.00 - 6.10 = 10.00
"Why does this customer have 10 EUR of credit?" is answered by reading the stream.
` },
      c`
public sealed record AccountOpened(Guid AccountId, string CustomerId);
public sealed record CreditIssued(Guid AccountId, decimal Amount, string Reason);
public sealed record CreditSpent(Guid AccountId, decimal Amount, Guid OrderId);
public sealed record CreditExpired(Guid AccountId, decimal Amount);

public sealed class StoreCreditAccount
{
    private readonly List<object> _pending = [];
    public Guid Id { get; private set; }
    public decimal Balance { get; private set; }
    public IReadOnlyList<object> PendingEvents => _pending;

    // Command: validate against current state, then emit an event (no direct mutation)
    public void Spend(decimal amount, Guid orderId)
    {
        if (amount > Balance) throw new DomainException($"Only {Balance:0.00} EUR store credit is available");
        Raise(new CreditSpent(Id, amount, orderId));
    }

    // Apply methods: the ONLY place state changes, used for new events and for replaying history
    public void Apply(AccountOpened e) => Id = e.AccountId;
    public void Apply(CreditIssued e) => Balance += e.Amount;
    public void Apply(CreditSpent e) => Balance -= e.Amount;
    public void Apply(CreditExpired e) => Balance -= e.Amount;

    private void Raise(object e)
    {
        switch (e)
        {
            case CreditSpent spent: Apply(spent); break;
            case CreditIssued issued: Apply(issued); break;
            case CreditExpired expired: Apply(expired); break;
        }
        _pending.Add(e);
    }
}
`,
      c`
// Marten: an asynchronous projection builds a read model from the events
public sealed class CreditSummary
{
    public Guid Id { get; set; }
    public decimal Balance { get; set; }
    public decimal TotalIssued { get; set; }
}

public sealed class CreditSummaryProjection : SingleStreamProjection<CreditSummary, Guid>
{
    public void Apply(CreditIssued e, CreditSummary s) { s.Balance += e.Amount; s.TotalIssued += e.Amount; }
    public void Apply(CreditSpent e, CreditSummary s) => s.Balance -= e.Amount;
    public void Apply(CreditExpired e, CreditSummary s) => s.Balance -= e.Amount;
}

builder.Services.AddMarten(o =>
{
    o.Connection(connectionString);
    o.Projections.Add<CreditSummaryProjection>(ProjectionLifecycle.Async);
}).AddAsyncDaemon(DaemonMode.Solo);
// The summary trails the stream by milliseconds to seconds: reads are eventually consistent.
`,
      c`
// Snapshot: load the latest stored state, then replay only the events after it
public async Task<StoreCreditAccount> LoadAsync(Guid id, CancellationToken ct)
{
    var snapshot = await snapshots.LatestAsync(id, ct);              // e.g. state as of event #39,800
    var account = snapshot?.Restore() ?? new StoreCreditAccount();
    await foreach (var e in eventStore.ReadStreamAsync(id, fromVersion: (snapshot?.Version ?? 0) + 1, ct))
        account.When(e);           // routes e to the matching Apply; ~200 events instead of 40,000
    return account;
}

// Upcasting: stored events are never rewritten; old shapes are converted when read
public sealed record CreditIssuedV1(Guid AccountId, decimal Amount);              // stored in 2024
// current shape: CreditIssued(Guid AccountId, decimal Amount, string Reason)

static object Upcast(object stored) => stored switch
{
    CreditIssuedV1 v1 => new CreditIssued(v1.AccountId, v1.Amount, Reason: "unspecified"),
    _ => stored
};
// Marten and the KurrentDB clients provide built-in snapshot and upcasting support.
`,
      c`
// Marten: PostgreSQL as an event store
builder.Services.AddMarten(o => o.Connection(builder.Configuration.GetConnectionString("Shop")!));

public sealed class SpendStoreCredit(IDocumentSession session)
{
    public async Task HandleAsync(Guid accountId, decimal amount, Guid orderId, CancellationToken ct)
    {
        var account = await session.Events.AggregateStreamAsync<StoreCreditAccount>(accountId, token: ct)
            ?? throw new InvalidOperationException($"Unknown store credit account {accountId}");

        account.Spend(amount, orderId);                               // validates, records CreditSpent
        session.Events.Append(accountId, account.PendingEvents.ToArray());
        await session.SaveChangesAsync(ct);
    }
}
// Alternatives: KurrentDB (formerly EventStoreDB), or Cosmos DB with its change feed.
// Worth the complexity where history matters to the business: ledgers, credits, claims, logistics.
`
    ]
  },

  'microservices-vs-monolith': {
    details: [
      "Microservices split a system into independently deployable services, each owning a business capability and its data, communicating over the network. A monolith is deployed as one unit. Neither is inherently better: microservices trade simplicity of development and operations for independence of teams, deployments and scaling.",
      "### Good and weak reasons",
      "Microservices pay off for organisational and operational reasons: several teams blocking each other on one release train, parts of the system with very different scaling needs (search during a sale versus admin screens), parts that must release several times a day while the rest releases monthly, or genuinely different technology needs such as a Python machine-learning model. 'Cleaner code' is not a good reason: a messy monolith split into services becomes a messy distributed system, with network failures and data consistency problems added.",
      "### Boundaries and data",
      "Service boundaries should follow bounded contexts, business capabilities that can complete their work mostly on their own. Boundaries drawn around entities or technical layers (a ProductService, OrderService and PricingService that must all be called synchronously to place an order) create a **distributed monolith**: all the costs of distribution with none of the independence. Each service owns its database; sharing tables between services couples their schemas and deployments and defeats the purpose. Data needed from another service is obtained through its API or kept as a local copy fed by its events.",
      "### Prerequisites",
      "Distribution multiplies operational work. Before splitting, invest in automated build and deployment per service, observability (distributed tracing, correlated structured logs, metrics, alerting), resilience on every remote call (timeouts, retries, circuit breakers), reliable messaging (outbox, idempotent consumers, dead-letter queues), versioned contracts with contract tests, and clear ownership and on-call. A modular monolith is often the better starting point, with services extracted when a concrete need appears."
    ],
    examples: [
      { name: 'Decision checklist', lang: 'text', src: c`
Good reasons to split out a service             Weak reasons
  several teams blocked by one release train      "microservices are cleaner"
  a part needs 50x the capacity at peak           "we might need to scale one day"
    (search and catalog during a sale)            "we want to try a new framework"
  a part releases daily, the rest monthly         "the code is messy" (it will be messy AND
  genuinely different technology needs              distributed, with network failures added)
    (a Python recommendation model)
` },
      { lang: 'text', src: c`
Wrong boundaries (around entities or layers): every feature spans services
  ProductService   PricingService   CustomerService   OrderService
  "Place an order" = six synchronous calls; one slow service stalls checkout;
  every feature needs coordinated releases. A distributed monolith.

Boundaries around bounded contexts: each service owns a capability end to end
  Catalog (browse, search)   Ordering (cart, checkout)   Fulfilment (pick, pack, ship)   Payments
  Checkout completes inside Ordering; Fulfilment reacts to OrderPaid asynchronously.
` },
      c`
// Shared tables: Fulfilment reads Ordering's tables directly
var pending = await fulfilmentDb.Database
    .SqlQuery<PendingOrder>($"SELECT id, shipping_address FROM ordering.orders WHERE status = 'Paid'")
    .ToListAsync(ct);
// Ordering renames a column and Fulfilment breaks in production; neither can change its schema alone.

// Owned data: Fulfilment keeps its own copy, fed by an event Ordering publishes
public sealed class OrderPaidConsumer(FulfilmentDb db) : IConsumer<OrderPaidV1>
{
    public async Task Consume(ConsumeContext<OrderPaidV1> context)
    {
        var message = context.Message;
        db.Shipments.Add(Shipment.Pending(message.OrderId, message.ShippingAddress, message.Lines));
        await db.SaveChangesAsync(context.CancellationToken);
    }
}
`,
      { lang: 'text', src: c`
Before the first split, have these in place:

  [ ] Delivery       every service builds, tests and deploys automatically (CI/CD, infrastructure as code)
  [ ] Observability  distributed tracing, structured logs with correlation ids, metrics, alerts
  [ ] Resilience     timeouts, retries with backoff and circuit breakers on every remote call
  [ ] Messaging      a broker, the outbox pattern, idempotent consumers, dead-letter handling
  [ ] Contracts      versioned APIs and events, consumer-driven contract tests
  [ ] Ownership      a team on call per service, runbooks, a one-command local environment (Aspire, Compose)

Without them, one request failing across five services is a mystery instead of a trace.
` }
    ]
  }
});
