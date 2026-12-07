DN.track({
  id: 'architecture',
  title: 'Architecture & DDD',
  ns: 'Architecture',
  stage: 'Architecture',
  patterns: true,
  blurb: 'Layered, Clean, Hexagonal, Onion and Vertical Slice architectures, modular monoliths, Domain-Driven Design (strategic and tactical), CQRS and event sourcing, and when microservices are worth it.',
  topics: [
    {
      id: 'layered-architecture',
      title: 'Layered (N-tier) architecture',
      level: 1,
      tags: ['layers', 'n-tier', 'architecture'],
      summary: 'Split the application into horizontal layers (presentation, business logic, data access), where each layer depends only on the layer below it. Simple and familiar, but the business layer ends up depending on the database.',
      points: [
        'Typical projects: `Web` -> `Business` (services) -> `DataAccess` (repositories, EF Core).',
        'Easy to understand and a reasonable start for CRUD-heavy apps.',
        'Weakness: business logic depends on data access, so the database shapes the domain and testing needs the data layer.',
        'Changes for one feature cut across every layer.',
        'Clean, Hexagonal and Onion architectures fix the dependency direction by inverting it.'
      ],
      use: ['Small to medium CRUD applications and teams new to layering.'],
      avoid: ['Rich business domains where logic should not depend on persistence.'],
      code: [{ name: 'Structure', lang: 'text', src: c`
Shop.Web            (controllers, views)      -> references Shop.Business
Shop.Business       (services, rules)         -> references Shop.DataAccess
Shop.DataAccess     (EF Core, repositories)   -> references the database

Dependency direction: Web -> Business -> DataAccess -> Database
` }],
      real: 'Many classic ASP.NET MVC and WebForms applications, and most enterprise templates before 2015, use a layered structure.',
      qa: [['What is the main weakness of a classic layered architecture?', 'The business layer depends on the data access layer, so domain logic is coupled to persistence details and hard to test in isolation.']],
      related: ['clean-architecture', 'onion-architecture', 'architecture-tests']
    },
    {
      id: 'clean-architecture',
      title: 'Clean Architecture',
      level: 2,
      tags: ['clean architecture', 'dependency rule', 'layers'],
      summary: 'Organise code in concentric rings with one rule: **source code dependencies point inward**. The domain and use cases sit at the centre and know nothing about frameworks, databases or UI.',
      points: [
        '**Domain**: entities, value objects, domain events, business rules. No dependencies.',
        '**Application**: use cases (commands, queries, handlers) and the interfaces they need (`IOrderRepository`, `IEmailSender`).',
        '**Infrastructure**: EF Core, messaging, file storage, external APIs, implementing application interfaces.',
        '**Presentation**: API endpoints or UI calling use cases; the composition root wires everything.',
        'Benefits: testable core, replaceable details. Costs: more projects and mapping; avoid it for simple CRUD.'
      ],
      use: ['Business logic is substantial and long-lived.', 'You want the domain testable without databases or web frameworks.'],
      avoid: ['Small CRUD services where the ceremony outweighs the benefit; Vertical Slice may fit better.'],
      code: [{ name: 'Projects', lang: 'text', src: c`
src/
  Shop.Domain/           Order, Money, OrderPlaced          (no references)
  Shop.Application/      PlaceOrder handler, IOrderRepository, IPaymentGateway  -> Domain
  Shop.Infrastructure/   ShopDb (EF Core), StripePaymentGateway, SmtpEmailSender -> Application
  Shop.Api/              Minimal API endpoints, Program.cs (composition root)  -> Application, Infrastructure
tests/
  Shop.Domain.Tests/  Shop.Application.Tests/  Shop.Api.IntegrationTests/
` }, { name: 'PlaceOrder.cs', src: c`
// Application layer: depends only on Domain and its own interfaces
public sealed record PlaceOrderCommand(CustomerId CustomerId, IReadOnlyList<LineInput> Lines);

public sealed class PlaceOrderHandler(IOrderRepository orders, IPaymentGateway payments, IUnitOfWork uow, TimeProvider time)
{
    public async Task<Result<OrderId>> HandleAsync(PlaceOrderCommand cmd, CancellationToken ct)
    {
        var order = Order.Place(cmd.CustomerId, cmd.Lines.Select(l => new OrderLine(l.Sku, l.Qty, l.Price)), time.GetUtcNow());
        var payment = await payments.AuthorizeAsync(order.Total, ct);
        if (!payment.Succeeded) return Error.Rule("Payment.Declined", payment.Reason);

        orders.Add(order);
        await uow.SaveChangesAsync(ct);
        return order.Id;
    }
}
` }],
      real: 'Popular .NET templates (Jason Taylor\'s CleanArchitecture, Ardalis CleanArchitecture) and Microsoft\'s eShopOnWeb reference app follow this structure.',
      qa: [['What is the dependency rule in Clean Architecture?', 'Source code dependencies may only point inward: outer rings (infrastructure, UI) depend on inner rings (application, domain), never the reverse.']],
      related: ['hexagonal-architecture', 'onion-architecture', 'dip', 'vertical-slice-architecture']
    },
    {
      id: 'hexagonal-architecture',
      title: 'Hexagonal architecture (Ports and Adapters)',
      level: 2,
      tags: ['ports and adapters', 'hexagonal', 'architecture'],
      summary: 'The application core talks to the outside world only through **ports** (interfaces it defines). **Adapters** plug technologies into those ports: HTTP, CLI and tests drive the app; databases, queues and email are driven by it.',
      points: [
        '**Driving (primary) ports**: how the world uses the app, such as use-case interfaces called by an HTTP adapter or a test.',
        '**Driven (secondary) ports**: what the app needs, such as `IOrderRepository` and `INotifier`, implemented by infrastructure adapters.',
        'The hexagon shape just means "many sides": there is nothing special about six.',
        'Swap adapters freely: in-memory adapters for tests, Postgres in production.',
        'Clean and Onion architectures are close relatives with different vocabulary.'
      ],
      use: ['The same core must be driven by several channels (API, messages, CLI, tests).', 'External systems are likely to change.'],
      avoid: ['A thin app with no meaningful core logic.'],
      code: [{ src: c`
// Driving port (what the app offers)
public interface IRegisterCustomer
{
    Task<CustomerId> RegisterAsync(string name, Email email, CancellationToken ct);
}

// Driven ports (what the app needs)
public interface ICustomerStore { Task<bool> EmailExistsAsync(Email email, CancellationToken ct); Task SaveAsync(Customer c, CancellationToken ct); }
public interface IWelcomeNotifier { Task WelcomeAsync(Customer c, CancellationToken ct); }

// Core
public sealed class RegisterCustomer(ICustomerStore store, IWelcomeNotifier notifier) : IRegisterCustomer
{
    public async Task<CustomerId> RegisterAsync(string name, Email email, CancellationToken ct)
    {
        if (await store.EmailExistsAsync(email, ct)) throw new BusinessRuleException("Email already registered.");
        var customer = Customer.Create(name, email);
        await store.SaveAsync(customer, ct);
        await notifier.WelcomeAsync(customer, ct);
        return customer.Id;
    }
}

// Driving adapter (HTTP)
app.MapPost("/customers", async (RegisterRequest req, IRegisterCustomer register, CancellationToken ct) =>
    Results.Created($"/customers/{await register.RegisterAsync(req.Name, new Email(req.Email), ct)}", null));

// Driven adapters
public sealed class PostgresCustomerStore(ShopDb db) : ICustomerStore { /* EF Core */ public Task<bool> EmailExistsAsync(Email e, CancellationToken ct) => db.Customers.AnyAsync(c => c.Email == e, ct); public async Task SaveAsync(Customer c, CancellationToken ct) { db.Add(c); await db.SaveChangesAsync(ct); } }
public sealed class InMemoryCustomerStore : ICustomerStore { private readonly List<Customer> _all = []; public Task<bool> EmailExistsAsync(Email e, CancellationToken ct) => Task.FromResult(_all.Any(c => c.Email == e)); public Task SaveAsync(Customer c, CancellationToken ct) { _all.Add(c); return Task.CompletedTask; } }
` }],
      real: 'ASP.NET Core endpoints and message consumers act as driving adapters; EF Core repositories, HTTP clients and email senders behind interfaces act as driven adapters.',
      qa: [['What is the difference between a driving and a driven port?', 'A driving port is how external actors use the application (called by HTTP, CLI, tests); a driven port is something the application needs from the outside (database, email), implemented by an adapter.']],
      related: ['clean-architecture', 'adapter', 'dip', 'onion-architecture']
    },
    {
      id: 'onion-architecture',
      title: 'Onion architecture',
      level: 2,
      tags: ['onion', 'layers', 'domain model'],
      summary: 'Jeffrey Palermo\'s Onion Architecture places the **domain model** at the centre, surrounded by domain services, application services, and an outer ring of infrastructure, UI and tests. All coupling points toward the centre.',
      points: [
        'Rings from the inside: Domain Model -> Domain Services -> Application Services -> Infrastructure, UI, Tests.',
        'Interfaces for infrastructure are declared in inner rings and implemented in the outer ring.',
        'Practically the same as Clean Architecture; it emphasises the domain model as the core.',
        'Infrastructure is treated as a replaceable detail at the edge.'
      ],
      use: ['Domain-centric applications where you want the model independent of technology.'],
      avoid: ['Data-driven CRUD apps without much domain behaviour.'],
      code: [{ name: 'Rings', lang: 'text', src: c`
          +-------------------------------------------+
          |  UI / API     Infrastructure     Tests    |   outer ring: details
          |   +-----------------------------------+   |
          |   |      Application Services         |   |   use cases, orchestration
          |   |   +---------------------------+   |   |
          |   |   |     Domain Services       |   |   |   logic spanning entities
          |   |   |   +-------------------+   |   |   |
          |   |   |   |   Domain Model    |   |   |   |   entities, value objects
          |   |   |   +-------------------+   |   |   |
          |   |   +---------------------------+   |   |
          |   +-----------------------------------+   |
          +-------------------------------------------+
          All dependencies point inward.
` }],
      real: 'Many .NET line-of-business systems built since 2010 use Onion terminology; it shaped later Clean Architecture templates.',
      qa: [['What sits at the centre of the Onion architecture?', 'The domain model (entities and value objects), with no dependencies on any outer ring.']],
      related: ['clean-architecture', 'hexagonal-architecture', 'layered-architecture']
    },
    {
      id: 'vertical-slice-architecture',
      title: 'Vertical Slice Architecture',
      level: 2,
      tags: ['vertical slices', 'feature folders', 'cqrs'],
      summary: 'Organise code by feature (a "slice" per request) instead of by technical layer. Each slice contains everything for one use case: endpoint, request, validation, handler and data access, so changes stay local.',
      points: [
        'Each slice can choose its own approach: EF Core for one, raw SQL for a report, no domain model for trivial CRUD.',
        'Minimises coupling between features; shared code is extracted only when duplication proves it.',
        'Pairs well with Minimal APIs and CQRS (one slice per command or query).',
        'Risk: duplicated business rules across slices; push shared rules into the domain model.',
        'Popularised in .NET by Jimmy Bogard.'
      ],
      use: ['Apps with many independent features and teams that want local, low-ceremony changes.'],
      avoid: ['Domains with dense shared rules where a central model must stay consistent (combine with a rich domain model instead).'],
      code: [{ name: 'Features/Orders/CancelOrder.cs', src: c`
public static class CancelOrder
{
    public sealed record Request(string Reason);

    public sealed class Validator : AbstractValidator<Request>
    {
        public Validator() => RuleFor(r => r.Reason).NotEmpty().MaximumLength(200);
    }

    public static void Map(IEndpointRouteBuilder app) =>
        app.MapPost("/orders/{id:guid}/cancel", Handle).WithTags("Orders");

    private static async Task<IResult> Handle(Guid id, Request request, IValidator<Request> validator, ShopDb db, CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(request, ct);
        if (!validation.IsValid) return Results.ValidationProblem(validation.ToDictionary());

        var order = await db.Orders.FindAsync([id], ct);
        if (order is null) return Results.NotFound();

        var result = order.Cancel(request.Reason);       // rule lives in the domain
        if (!result.IsSuccess) return Results.Conflict(result.Error!.Message);

        await db.SaveChangesAsync(ct);
        return Results.NoContent();
    }
}
` }],
      real: 'Libraries and templates such as FastEndpoints, Carter, Wolverine HTTP endpoints and many Minimal API samples encourage slice-per-feature organisation.',
      qa: [['How does Vertical Slice Architecture differ from layered architecture?', 'It groups code by feature (each request is a self-contained slice through all technical concerns) rather than by technical layer, so a feature change touches one place.']],
      related: ['cohesion-coupling', 'minimal-apis', 'cqrs', 'clean-architecture']
    },
    {
      id: 'modular-monolith',
      title: 'Modular monolith',
      level: 3,
      tags: ['modular monolith', 'modules', 'boundaries'],
      summary: 'One deployable application split into strongly isolated business modules (Orders, Catalog, Billing), each with its own data and public API. You get clear boundaries without the operational cost of microservices.',
      points: [
        'Modules communicate through public contracts (interfaces or in-process messages), never by reaching into each other\'s tables or internals.',
        'Each module owns its schema (separate DbContext and database schema).',
        'Enforce boundaries with `internal` types, separate projects and architecture tests.',
        'A well-bounded module can later be extracted into a microservice if scaling or team autonomy demands it.',
        'Often the best default for new systems: start modular, distribute later only when needed.'
      ],
      use: ['A growing system that needs clear ownership and boundaries but not independent deployment yet.'],
      avoid: ['Tiny apps (too much structure) or when teams truly need independent deploys and scaling now.'],
      code: [{ name: 'Structure', lang: 'text', src: c`
src/
  Shop.Host/                       Program.cs: registers every module
  Modules/
    Catalog/
      Catalog.Contracts/           public: ICatalogApi, ProductPriceChanged event
      Catalog.Core/                internal: entities, handlers, CatalogDb (schema "catalog")
    Ordering/
      Ordering.Contracts/
      Ordering.Core/               uses Catalog.Contracts only, OrderingDb (schema "ordering")
    Billing/
      ...
` }, { name: 'Module.cs', src: c`
// Catalog.Contracts (public)
public interface ICatalogApi
{
    Task<decimal?> GetPriceAsync(string sku, CancellationToken ct);
}

// Catalog.Core (internal implementation)
internal sealed class CatalogApi(CatalogDb db) : ICatalogApi
{
    public async Task<decimal?> GetPriceAsync(string sku, CancellationToken ct) =>
        await db.Products.Where(p => p.Sku == sku).Select(p => (decimal?)p.Price).FirstOrDefaultAsync(ct);
}

public static class CatalogModule
{
    public static IServiceCollection AddCatalogModule(this IServiceCollection services, IConfiguration config)
    {
        services.AddDbContext<CatalogDb>(o => o.UseNpgsql(config.GetConnectionString("Shop"),
            x => x.MigrationsHistoryTable("__EFMigrationsHistory", "catalog")));
        services.AddScoped<ICatalogApi, CatalogApi>();
        return services;
    }
}
` }],
      real: 'Shopify and many .NET teams publicly describe modular monoliths; Milan Jovanovic and Kamil Grzybek have popular .NET reference implementations.',
      qa: [['What distinguishes a modular monolith from a plain monolith?', 'Strict module boundaries: each module owns its data and exposes only a public contract, so modules cannot reach into each other\'s internals or tables even though they deploy together.']],
      related: ['microservices-vs-monolith', 'ddd-strategic', 'architecture-tests', 'cohesion-coupling']
    },
    {
      id: 'ddd-strategic',
      title: 'DDD: bounded contexts and ubiquitous language',
      level: 3,
      tags: ['ddd', 'bounded context', 'ubiquitous language', 'context map'],
      summary: 'Strategic Domain-Driven Design splits a large domain into **bounded contexts**: areas where a model and its language are consistent. "Customer" in Sales and "Customer" in Support can be different models on purpose.',
      points: [
        '**Ubiquitous language**: developers and domain experts use the same terms in conversation and code.',
        '**Bounded context**: the boundary within which a model applies; a natural unit for a module, team or service.',
        '**Subdomains**: core (your competitive advantage, invest here), supporting, and generic (buy or use off-the-shelf).',
        '**Context map**: how contexts relate: customer/supplier, conformist, anti-corruption layer, shared kernel, published language.',
        'An **anti-corruption layer** translates an external or legacy model so it does not leak into yours.'
      ],
      use: ['Large or complex domains with several teams or departments.', 'You notice the same word meaning different things in different parts of the business.'],
      avoid: ['Small apps with a single, simple model.'],
      code: [{ src: c`
// Sales context: a customer is someone who buys
namespace Sales;
public sealed class Customer(CustomerId id, string name, CreditLimit limit)
{
    public CustomerId Id { get; } = id;
    public CreditLimit Limit { get; private set; } = limit;
}

// Support context: the same person is a requester with tickets and an SLA
namespace Support;
public sealed class Requester(Guid id, string email, SlaTier tier)
{
    public Guid Id { get; } = id;
    public SlaTier Tier { get; } = tier;
}

// Anti-corruption layer: translate a legacy CRM model into our Sales model
namespace Sales.Integration;
public sealed class CrmCustomerTranslator
{
    public Customer Translate(LegacyCrmRecord r) =>
        new(new CustomerId(Guid.Parse(r.CUST_GUID)), r.CUST_NM.Trim(), new CreditLimit(decimal.Parse(r.CR_LMT, CultureInfo.InvariantCulture)));
}
` }],
      real: 'Microsoft\'s eShop reference application splits Catalog, Basket, Ordering and Identity into bounded contexts with separate data stores.',
      qa: [['What is a bounded context?', 'An explicit boundary within which a particular domain model and its ubiquitous language are consistent; the same term may mean something different in another context.']],
      related: ['ddd-aggregates', 'modular-monolith', 'microservices-vs-monolith', 'adapter']
    },
    {
      id: 'ddd-entities-value-objects',
      title: 'DDD: entities and value objects',
      level: 2,
      tags: ['ddd', 'entities', 'value objects'],
      summary: 'An **entity** has an identity that persists while its attributes change (a customer, an order). A **value object** is defined only by its values, is immutable and replaceable (money, an address, a date range).',
      points: [
        'Entities compare by ID; value objects compare by all their values.',
        'Value objects validate themselves on creation, so an invalid `Email` or negative `Money` cannot exist.',
        'Put behaviour on value objects (`Money.Add`, `DateRange.Overlaps`): they absorb logic that would otherwise be scattered.',
        'C# records and record structs are natural value objects; EF Core maps them as complex or owned types.',
        'Prefer value objects; make something an entity only when identity and lifecycle matter.'
      ],
      use: ['Modelling domain concepts so rules live in the model and invalid states are impossible.'],
      avoid: ['Treating every column as a primitive (primitive obsession).'],
      code: [{ src: c`
public sealed record Money
{
    public decimal Amount { get; }
    public string Currency { get; }

    public Money(decimal amount, string currency)
    {
        if (amount < 0) throw new ArgumentOutOfRangeException(nameof(amount));
        if (currency.Length != 3) throw new ArgumentException("Use an ISO 4217 code.", nameof(currency));
        (Amount, Currency) = (decimal.Round(amount, 2), currency.ToUpperInvariant());
    }

    public Money Add(Money other) => other.Currency == Currency
        ? new Money(Amount + other.Amount, Currency)
        : throw new InvalidOperationException("Cannot add different currencies.");

    public static Money Zero(string currency) => new(0, currency);
}

public sealed record DateRange(DateOnly Start, DateOnly End)
{
    public bool Overlaps(DateRange other) => Start <= other.End && other.Start <= End;
}

public sealed class Customer                       // entity: identity matters
{
    public CustomerId Id { get; }
    public string Name { get; private set; }
    public Email Email { get; private set; }

    public Customer(CustomerId id, string name, Email email) => (Id, Name, Email) = (id, name, email);
    public void ChangeEmail(Email newEmail) => Email = newEmail;   // same customer, new value
}
` }],
      real: '`DateTime`, `TimeSpan`, `Guid`, `decimal` and `Uri` are value objects in the BCL: immutable and compared by value.',
      qa: [['How do you decide between an entity and a value object?', 'If you care about which specific instance it is over time (identity and lifecycle), it is an entity; if any instance with the same values is interchangeable, it is a value object.']],
      related: ['ddd-aggregates', 'records-immutability', 'strongly-typed-ids', 'code-smells']
    },
    {
      id: 'ddd-aggregates',
      title: 'DDD: aggregates',
      level: 3,
      tags: ['ddd', 'aggregates', 'invariants', 'consistency'],
      summary: 'An **aggregate** is a cluster of entities and value objects treated as one unit for changes, with a single **aggregate root** as the entry point. It enforces its invariants and is saved in one transaction.',
      points: [
        'Outside code holds references only to the root and changes the aggregate only through the root\'s methods.',
        'Keep aggregates small: the boundary is defined by invariants that must be consistent immediately.',
        'Reference other aggregates by ID, not by object reference.',
        'One transaction should change one aggregate; coordinate several with domain events and eventual consistency.',
        'Repositories load and save whole aggregates.'
      ],
      use: ['Business rules span several objects and must always hold together (order total limits, unique lines).'],
      avoid: ['Huge aggregates that load half the database and cause concurrency conflicts.'],
      code: [{ src: c`
public sealed class Order                                  // aggregate root
{
    private readonly List<OrderLine> _lines = [];
    private readonly List<IDomainEvent> _events = [];

    public OrderId Id { get; } = OrderId.New();
    public CustomerId CustomerId { get; }                  // other aggregate referenced by ID
    public OrderStatus Status { get; private set; } = OrderStatus.Draft;
    public IReadOnlyList<OrderLine> Lines => _lines;
    public Money Total => _lines.Aggregate(Money.Zero("USD"), (sum, l) => sum.Add(l.Subtotal));

    public Order(CustomerId customerId) => CustomerId = customerId;

    public void AddLine(string sku, int qty, Money price)
    {
        if (Status != OrderStatus.Draft) throw new BusinessRuleException("Only draft orders can change.");
        if (qty <= 0) throw new BusinessRuleException("Quantity must be positive.");
        if (Total.Amount + price.Amount * qty > 50_000)                 // check before changing state
            throw new BusinessRuleException("Orders above 50,000 need a quote.");

        var existing = _lines.FirstOrDefault(l => l.Sku == sku);
        if (existing is not null) existing.Increase(qty);
        else _lines.Add(new OrderLine(sku, qty, price));
    }

    public void Submit()
    {
        if (_lines.Count == 0) throw new BusinessRuleException("Cannot submit an empty order.");
        Status = OrderStatus.Submitted;
        _events.Add(new OrderSubmitted(Id, CustomerId, Total));
    }

    public IReadOnlyList<IDomainEvent> PullDomainEvents() { var e = _events.ToList(); _events.Clear(); return e; }
}

public sealed class OrderLine(string sku, int qty, Money price)   // internal entity, changed only via Order
{
    public string Sku { get; } = sku;
    public int Quantity { get; private set; } = qty;
    public Money Subtotal => new(price.Amount * Quantity, price.Currency);
    internal void Increase(int by) => Quantity += by;
}
` }],
      real: 'EF Core supports aggregate-friendly mapping: private setters, backing fields for collections, owned/complex types for value objects, and optimistic concurrency tokens on the root.',
      qa: [['Why should one transaction modify only one aggregate?', 'Aggregates are consistency boundaries; changing several in one transaction increases contention and coupling, so cross-aggregate rules are handled with domain events and eventual consistency.']],
      related: ['ddd-entities-value-objects', 'domain-events', 'repository', 'efcore-concurrency']
    },
    {
      id: 'domain-events',
      title: 'Domain events',
      level: 3,
      tags: ['ddd', 'domain events', 'decoupling'],
      summary: 'A domain event records something meaningful that happened in the domain (`OrderSubmitted`, `PaymentFailed`). Other parts of the system react to it without the aggregate knowing about them.',
      points: [
        'Name events in the past tense using the ubiquitous language.',
        'Aggregates record events; the unit of work dispatches them after (or as part of) saving.',
        'In-process handlers update other aggregates, send emails or write read models.',
        '**Integration events** cross service boundaries via a broker; publish them through an outbox for reliability.',
        'Keep events small and immutable: IDs and the facts that changed.'
      ],
      use: ['Side effects of a domain change should be decoupled from the aggregate.', 'Several bounded contexts must react to the same fact.'],
      avoid: ['Using events to hide a simple synchronous call whose result you need immediately.'],
      code: [{ src: c`
public interface IDomainEvent { DateTimeOffset OccurredAt { get; } }
public sealed record OrderSubmitted(OrderId OrderId, CustomerId CustomerId, Money Total) : IDomainEvent
{
    public DateTimeOffset OccurredAt { get; } = DateTimeOffset.UtcNow;
}

public interface IDomainEventHandler<in T> where T : IDomainEvent
{
    Task HandleAsync(T domainEvent, CancellationToken ct);
}

public sealed class ReserveStockOnOrderSubmitted(IInventory inventory) : IDomainEventHandler<OrderSubmitted>
{
    public Task HandleAsync(OrderSubmitted e, CancellationToken ct) => inventory.ReserveAsync(e.OrderId, ct);
}

public sealed class DomainEventDispatcher(IServiceProvider sp) : IDomainEventDispatcher
{
    public async Task DispatchAsync(IEnumerable<IDomainEvent> events, CancellationToken ct)
    {
        foreach (var e in events)
        {
            var handlerType = typeof(IDomainEventHandler<>).MakeGenericType(e.GetType());
            foreach (dynamic handler in sp.GetServices(handlerType))
                await handler.HandleAsync((dynamic)e, ct);
        }
    }
}
` }],
      real: 'MediatR notifications, Wolverine, MassTransit and the eShop reference app are common ways to dispatch domain and integration events in .NET.',
      qa: [['What is the difference between a domain event and an integration event?', 'A domain event is handled inside the same bounded context and process; an integration event is published to other services through a message broker, typically via an outbox.']],
      related: ['ddd-aggregates', 'observer', 'outbox', 'pub-sub', 'unit-of-work']
    },
    {
      id: 'cqrs',
      title: 'CQRS',
      level: 3,
      tags: ['cqrs', 'commands', 'queries', 'read models'],
      summary: 'Command Query Responsibility Segregation uses different models to change data (commands) and to read data (queries). Writes go through the domain model; reads use optimised projections.',
      points: [
        '**Commands** express intent (`PlaceOrder`), change state, return little (an ID or result).',
        '**Queries** return DTOs shaped for a screen and never change state.',
        'Simple CQRS: same database, EF Core for commands, `AsNoTracking` projections or Dapper for queries.',
        'Advanced CQRS: separate read stores updated from events, accepting eventual consistency.',
        'Do not confuse it with event sourcing; they combine well but are independent.'
      ],
      use: ['Reads and writes have very different shapes or load.', 'Complex domains where the write model should not be bent to serve every screen.'],
      avoid: ['Simple CRUD where one model serves both well.'],
      code: [{ src: c`
// Command side: domain model + unit of work
public sealed record SubmitOrder(Guid OrderId);

public sealed class SubmitOrderHandler(IOrderRepository orders, IUnitOfWork uow)
{
    public async Task HandleAsync(SubmitOrder cmd, CancellationToken ct)
    {
        var order = await orders.GetAsync(new OrderId(cmd.OrderId), ct) ?? throw new NotFoundException("Order");
        order.Submit();
        await uow.SaveChangesAsync(ct);
    }
}

// Query side: thin, fast projection straight to a DTO
public sealed record OrderListItem(Guid Id, string Customer, int Lines, decimal Total, string Status);

public sealed class GetCustomerOrders(NpgsqlDataSource db)
{
    public async Task<IReadOnlyList<OrderListItem>> HandleAsync(Guid customerId, CancellationToken ct)
    {
        await using var conn = await db.OpenConnectionAsync(ct);
        var rows = await conn.QueryAsync<OrderListItem>("""
            SELECT o.id, c.name AS customer, COUNT(l.id) AS lines, o.total, o.status
            FROM ordering.orders o
            JOIN ordering.customers c ON c.id = o.customer_id
            LEFT JOIN ordering.order_lines l ON l.order_id = o.id
            WHERE o.customer_id = @customerId
            GROUP BY o.id, c.name
            ORDER BY o.created_at DESC
            """, new { customerId });
        return rows.AsList();
    }
}
` }],
      real: 'MediatR, Wolverine and Marten (with projections) are frequently used to implement CQRS in .NET; Microsoft\'s eShop Ordering service follows it.',
      qa: [['Does CQRS require separate databases or event sourcing?', 'No. The core idea is separate models for reads and writes; they can share one database. Separate stores and event sourcing are optional extensions.']],
      related: ['command', 'event-sourcing', 'dapper', 'mediatr', 'vertical-slice-architecture']
    },
    {
      id: 'event-sourcing',
      title: 'Event sourcing',
      level: 4,
      tags: ['event sourcing', 'event store', 'projections'],
      summary: 'Store every change to an aggregate as an immutable event in an append-only log. Current state is rebuilt by replaying events, and read models (projections) are built from the same stream.',
      points: [
        'The event stream is the source of truth; you get a full audit history and can answer "how did we get here?".',
        'Aggregates apply events to themselves (`Apply(Deposited e)`); commands validate and emit new events.',
        'Projections build query models asynchronously, so reads are eventually consistent.',
        'Snapshots speed up loading long streams; event versioning (upcasting) handles schema changes.',
        'Tooling: Marten (PostgreSQL), EventStoreDB/KurrentDB, Azure Cosmos DB change feed. Adds real complexity; use it where history is a business requirement.'
      ],
      use: ['Audit and history are core requirements (finance, ledgers, compliance).', 'You need temporal queries or to rebuild read models in new shapes.'],
      avoid: ['Simple CRUD domains; the operational and conceptual cost is high.'],
      code: [{ src: c`
public abstract record AccountEvent;
public sealed record AccountOpened(Guid Id, string Owner) : AccountEvent;
public sealed record Deposited(decimal Amount) : AccountEvent;
public sealed record Withdrawn(decimal Amount) : AccountEvent;

public sealed class Account
{
    private readonly List<AccountEvent> _pending = [];
    public Guid Id { get; private set; }
    public decimal Balance { get; private set; }
    public IReadOnlyList<AccountEvent> PendingEvents => _pending;

    public static Account Open(Guid id, string owner) { var a = new Account(); a.Raise(new AccountOpened(id, owner)); return a; }

    public void Withdraw(decimal amount)
    {
        if (amount > Balance) throw new BusinessRuleException("Insufficient funds.");   // decide
        Raise(new Withdrawn(amount));                                                   // record
    }
    public void Deposit(decimal amount) => Raise(new Deposited(amount));

    public static Account Replay(IEnumerable<AccountEvent> history)
    {
        var a = new Account();
        foreach (var e in history) a.Apply(e);
        return a;
    }

    private void Raise(AccountEvent e) { Apply(e); _pending.Add(e); }

    private void Apply(AccountEvent e)
    {
        switch (e)
        {
            case AccountOpened o: Id = o.Id; break;
            case Deposited d: Balance += d.Amount; break;
            case Withdrawn w: Balance -= w.Amount; break;
        }
    }
}

// With Marten: append and load
await using var session = store.LightweightSession();
session.Events.Append(accountId, new Deposited(100m));
await session.SaveChangesAsync(ct);
var account = await session.Events.AggregateStreamAsync<Account>(accountId, token: ct);
` }],
      real: 'Marten turns PostgreSQL into an event store for .NET; EventStoreDB (now KurrentDB) has an official .NET client; Git is a familiar example of an event-sourced history.',
      qa: [['How is current state obtained in an event-sourced system?', 'By replaying the aggregate\'s stored events in order (optionally starting from a snapshot) and applying each one to rebuild its state.']],
      related: ['cqrs', 'domain-events', 'memento', 'saga']
    },
    {
      id: 'microservices-vs-monolith',
      title: 'Monolith or microservices?',
      level: 3,
      tags: ['microservices', 'monolith', 'trade-offs'],
      summary: 'Microservices split a system into independently deployable services that own their data. They solve organisational scaling problems but add distributed-system complexity. A modular monolith is usually the better starting point.',
      table: {
        title: 'Trade-offs',
        head: ['', 'Modular monolith', 'Microservices'],
        rows: [
          ['Deployment', 'One unit', 'Independent per service'],
          ['Data consistency', 'Local transactions', 'Eventual consistency, sagas, outbox'],
          ['Scaling', 'Whole app', 'Per service'],
          ['Team autonomy', 'Shared release train', 'High, if boundaries are right'],
          ['Operational cost', 'Low', 'High: observability, networking, CI/CD per service'],
          ['Failure modes', 'In-process', 'Network partitions, partial failures, retries'],
          ['Refactoring boundaries', 'Cheap (move code)', 'Expensive (change contracts and data)']
        ]
      },
      points: [
        'Choose microservices for team scaling, independent release cadence, or very different scaling and technology needs, not for "clean code".',
        'Draw service boundaries around bounded contexts; wrong boundaries create a distributed monolith.',
        'Each service owns its database; never share tables between services.',
        'Invest in observability, automated deployment and resilience before splitting.'
      ],
      use: ['Many teams need to deploy independently.', 'Parts of the system have very different scaling, availability or technology needs.'],
      avoid: ['A small team, an unclear domain, or no platform for deployment and observability.'],
      code: [{ name: 'Decision checklist', lang: 'text', src: c`
Split a module out into a service only if most answers are yes:

[ ] Is the boundary a stable bounded context with its own data?
[ ] Does a separate team own it end to end?
[ ] Does it need a different release cadence or scaling profile?
[ ] Can callers tolerate eventual consistency and network failures?
[ ] Do we have CI/CD, tracing, metrics and on-call for one more service?
` }],
      real: 'Microsoft\'s eShop reference app demonstrates microservices with Aspire; Segment publicly moved back from microservices to a monolith when the costs outweighed the benefits, and Shopify runs its core as a modular monolith.',
      qa: [['What is a distributed monolith?', 'A system split into services that are still tightly coupled (shared databases, synchronous call chains, lockstep deployments), giving the costs of microservices without their independence.']],
      related: ['modular-monolith', 'ddd-strategic', 'api-gateway', 'saga']
    }
  ]
});
