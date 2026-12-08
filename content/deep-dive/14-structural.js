DN.deepDive({
  'adapter': {
    details: [
      "The Adapter pattern converts the interface of an existing class into another interface that clients expect. It lets code work with components whose shape it cannot or should not change: vendor SDKs, legacy services, generated clients, or APIs designed for another purpose.",
      "### Structure",
      "The **Target** is the interface your code wants, defined in your own terms (`IFraudCheck.AssessAsync(order)`). The **Adaptee** is the existing API with its own vocabulary and types (a vendor's `ScoreTransactionAsync` returning a score and a decision string). The **Adapter** implements the Target and translates each call: it maps your types to the adaptee's request, calls it, and maps the response back. The **Client** depends only on the Target.",
      "### Object and class adapters",
      "An **object adapter** wraps an instance of the adaptee through composition. It is the normal choice in C#: it works with sealed classes and interfaces, can adapt any subclass of the adaptee, and exposes only the Target's members. A **class adapter** inherits from the adaptee and implements the Target; with single inheritance and sealed classes it is rarely possible or desirable in C#, and it leaks all of the adaptee's public members.",
      "### Adapters in architecture",
      "Hexagonal (ports and adapters) and Clean Architecture are built around this pattern. The application core defines **ports**, interfaces such as `IPaymentGateway` and `IOrderRepository`; **adapters** in the infrastructure layer implement them for a specific technology (a payment SDK, EF Core, SMTP), and driving adapters (HTTP endpoints, message consumers) call into the core. Keep adapters thin: translation, error mapping and protocol details only. Business rules hidden in an adapter disappear silently when the vendor is replaced."
    ],
    examples: [
      c`
// Target: what our checkout wants, in our vocabulary
public interface IFraudCheck
{
    Task<FraudVerdict> AssessAsync(Order order, CancellationToken ct);
}

// Adaptee: a vendor SDK we cannot change, with its own shapes:
//   RiskClient.ScoreTransactionAsync(TransactionRequest) -> RiskResponse { Score 0-1000, Decision "ACCEPT" | "REVIEW" | "DENY" }

// Adapter: implements the Target by translating to and from the Adaptee
public sealed class RiskVendorFraudCheck(RiskClient client) : IFraudCheck
{
    public async Task<FraudVerdict> AssessAsync(Order order, CancellationToken ct)
    {
        RiskResponse response = await client.ScoreTransactionAsync(new TransactionRequest
        {
            AmountCents = (long)(order.Total * 100),
            CurrencyIso = order.Currency,
            Email = order.CustomerEmail,
            IpAddress = order.ClientIp
        }, ct);

        return response.Decision switch
        {
            "ACCEPT" => FraudVerdict.Approve,
            "REVIEW" => FraudVerdict.ManualReview,
            _ => FraudVerdict.Reject
        };
    }
}
// Client: CheckoutService depends on IFraudCheck and never sees RiskClient's types.
`,
      c`
// Object adapter (the usual choice in C#): wraps an instance
public sealed class LegacyInventoryAdapter(LegacyInventoryService legacy) : IStockLevels
{
    public Task<int> OnHandAsync(string sku, CancellationToken ct) =>
        Task.FromResult(legacy.GetQty(sku, warehouseCode: "MAIN"));
}

// Class adapter: inherits from the adaptee. Rare in C#: impossible if the class is sealed,
// uses up the single base class, and every public member of the legacy class leaks through
public sealed class LegacyInventoryClassAdapter : LegacyInventoryService, IStockLevels
{
    public Task<int> OnHandAsync(string sku, CancellationToken ct) =>
        Task.FromResult(GetQty(sku, warehouseCode: "MAIN"));
}
`,
      { lang: 'text', src: c`
Driving adapters (call into the application)
  OrdersEndpoints (HTTP)      OrderPlacedConsumer (RabbitMQ)      ImportCommand (CLI)
            |                            |                                |
            v                            v                                v
Application core: use cases and domain, which define the ports (interfaces)
  PlaceOrderHandler    Order    IPaymentGateway    IOrderRepository    IEmailSender
            ^                            ^                                ^
            |                            |                                |
Driven adapters (implement the ports)
  StripePaymentGateway         EfOrderRepository                  SmtpEmailSender

Every adapter translates between an outside shape (HTTP, SQL, a vendor SDK) and the core's own types.
` },
      c`
// Too much: business rules hidden inside the adapter
public async Task<FraudVerdict> AssessAsync(Order order, CancellationToken ct)
{
    if (order.Customer.IsVip) return FraudVerdict.Approve;                               // business rule
    if (order.Total > 1000m && order.IsFirstOrder) return FraudVerdict.ManualReview;     // business rule
    var response = await client.ScoreTransactionAsync(Map(order), ct);
    return Map(response);
}
// Replace the fraud vendor and these rules silently disappear.

// Thin adapter (translation only) plus a domain policy that is visible and tested
public sealed class FraudPolicy(IFraudCheck fraudCheck)
{
    public async Task<FraudVerdict> AssessAsync(Order order, CancellationToken ct)
    {
        if (order.Customer.IsVip) return FraudVerdict.Approve;
        var verdict = await fraudCheck.AssessAsync(order, ct);
        return verdict == FraudVerdict.Approve && order.Total > 1000m && order.IsFirstOrder
            ? FraudVerdict.ManualReview
            : verdict;
    }
}
`
    ]
  },

  'bridge': {
    details: [
      "The Bridge pattern decouples an abstraction from its implementation so the two can vary independently. When a concept has two dimensions of variation, such as *what* message is sent and *how* it is delivered, inheritance alone forces a class for every combination. Bridge splits them into two hierarchies connected by composition.",
      "### Structure",
      "The **Abstraction** defines the high-level operations and holds a reference to an **Implementor**. **RefinedAbstractions** extend the abstraction (an order-shipped notification, a password-reset notification). The **Implementor** is an interface for the low-level operations (`IMessageChannel.SendAsync`), and **ConcreteImplementors** provide them (email, SMS, push). Any refined abstraction can work with any implementor.",
      "### Avoiding the N x M explosion",
      "With three message types and three channels, a single inheritance hierarchy needs nine classes, and each new channel or message type adds three more. With Bridge you write three plus three, and a new channel is one class that immediately works with every message. Each hierarchy can be tested, extended and reasoned about on its own.",
      "### Bridge versus Strategy",
      "In code, Bridge looks like Strategy: an object holding a reference to an interface. The difference is intent and scope. Bridge is a structural decision made up front to let two hierarchies evolve independently; Strategy swaps one algorithm inside a class, often per call. Platform abstractions are typical bridges: `ILogger` with its many providers, ADO.NET's `DbConnection` with SqlClient, Npgsql and MySqlConnector, and UI toolkits that render the same controls on different platforms."
    ],
    examples: [
      c`
// Implementor: HOW a message is delivered
public interface IMessageChannel
{
    Task SendAsync(string recipient, string subject, string body, CancellationToken ct);
}

// ConcreteImplementors
public sealed class EmailChannel(ISmtpClient smtp) : IMessageChannel { /* full HTML body */ }
public sealed class SmsChannel(ISmsProvider sms) : IMessageChannel { /* subject dropped, body shortened */ }
public sealed class PushChannel(IPushService push) : IMessageChannel { /* title + body to the app */ }

// Abstraction: WHAT is communicated; holds a reference to the implementor
public abstract class CustomerNotification(IMessageChannel channel)
{
    protected IMessageChannel Channel { get; } = channel;
    public abstract Task SendAsync(Customer customer, CancellationToken ct);
}

// RefinedAbstractions
public sealed class OrderShippedNotification(IMessageChannel channel, Order order) : CustomerNotification(channel)
{
    public override Task SendAsync(Customer customer, CancellationToken ct) =>
        Channel.SendAsync(customer.PreferredContact, $"Order {order.Reference} has shipped",
            $"Track your parcel: {order.TrackingUrl}", ct);
}

public sealed class BackInStockNotification(IMessageChannel channel, Product product) : CustomerNotification(channel)
{
    public override Task SendAsync(Customer customer, CancellationToken ct) =>
        Channel.SendAsync(customer.PreferredContact, $"{product.Name} is back in stock",
            $"Order it here: https://shop.example/p/{product.Sku}", ct);
}
`,
      { lang: 'text', src: c`
Without Bridge: one class per combination
  OrderShippedEmail     OrderShippedSms     OrderShippedPush
  PasswordResetEmail    PasswordResetSms    PasswordResetPush
  BackInStockEmail      BackInStockSms      BackInStockPush
  3 messages x 3 channels = 9 classes. A 4th channel adds 3 more; a 4th message adds 3 more.

With Bridge: two independent hierarchies
  Messages: OrderShipped, PasswordReset, BackInStock     (3 classes)
  Channels: Email, Sms, Push                             (3 classes)
  3 + 3 = 6 classes. A WhatsApp channel is ONE new class that works with every message.
` },
      c`
// Bridge: a structural split designed up front. Two hierarchies (what / how) evolve
// independently, and every notification is built on some channel.
var notice = new OrderShippedNotification(new SmsChannel(sms), order);
await notice.SendAsync(customer, ct);

// Strategy: one algorithm inside a class is swappable, often chosen per call
public sealed class ShippingCostCalculator(IShippingRateStrategy strategy)
{
    public decimal Cost(Parcel parcel) => strategy.Rate(parcel);
}
var cost = new ShippingCostCalculator(new WeightBasedRates()).Cost(parcel);

// The code shape is the same (an object holding an interface); the intent is different.
`,
      c`
// ILogger is the abstraction your code uses; logging providers are the implementors.
// Either side can vary without touching the other.
builder.Logging.ClearProviders();
builder.Logging.AddConsole();
builder.Logging.AddOpenTelemetry(o => o.AddOtlpExporter());

public sealed class RefundService(ILogger<RefundService> logger)
{
    public void Refund(Order order) => logger.LogInformation("Refunded order {OrderId}", order.Id);
}

// ADO.NET is another bridge: DbConnection and DbCommand on one side, and the
// SqlClient, Npgsql or MySqlConnector providers on the other.
`
    ]
  },

  'composite': {
    details: [
      "The Composite pattern composes objects into tree structures and lets clients treat individual objects and groups of objects uniformly. A product bundle can contain products and other bundles, and code that asks for a price does not need to care which one it has.",
      "### Structure",
      "The **Component** is the common interface (`ICatalogItem` with `Price` and `WeightKg`). A **Leaf** is an individual element (a product). A **Composite** holds child components and implements operations by delegating to them, typically combining the results (summing prices, rendering children inside its own markup). The **Client** works with components without distinguishing leaves from composites.",
      "### Recursion made simple",
      "Operations that would otherwise need explicit tree-walking code become natural: a bundle's price is its children's prices minus a discount, a menu group renders its children inside a list, a rule group is satisfied when all or any of its child rules are. Adding a new kind of leaf or composite does not change the client.",
      "### Where it fits, and a design choice",
      "Composites appear wherever data is naturally hierarchical: product bundles and category trees, navigation menus, file systems, organisation charts and approval hierarchies, UI component trees, expression and rule trees, and document structures. The main design decision is where child-management methods such as `Add` and `Remove` live. On the composite only is type-safe, since a leaf can never be asked to hold children, but clients must know they hold a composite to add to it. On the component interface is more uniform but forces leaves to reject the call at run time. C# code usually prefers the safer form."
    ],
    examples: [
      c`
// Component
public interface ICatalogItem
{
    string Name { get; }
    decimal Price { get; }
    decimal WeightKg { get; }
}

// Leaf
public sealed record Product(string Name, decimal Price, decimal WeightKg) : ICatalogItem;

// Composite: holds children and delegates to them
public sealed class Bundle(string name, decimal discount) : ICatalogItem
{
    private readonly List<ICatalogItem> _items = [];

    public string Name => name;
    public decimal Price => Math.Round(_items.Sum(i => i.Price) * (1 - discount), 2);
    public decimal WeightKg => _items.Sum(i => i.WeightKg);

    public Bundle Add(ICatalogItem item) { _items.Add(item); return this; }
}

// Client: products and bundles, nested to any depth, are handled the same way
var starterKit = new Bundle("Pour-over starter kit", discount: 0.10m)
    .Add(new Product("Ceramic dripper", 24.00m, 0.4m))
    .Add(new Product("Filters x100", 5.50m, 0.1m))
    .Add(new Bundle("Coffee duo", discount: 0.05m)
        .Add(new Product("Ethiopia 250 g", 9.50m, 0.25m))
        .Add(new Product("Colombia 250 g", 8.90m, 0.25m)));

Console.WriteLine(starterKit.Price);       // 42.28
Console.WriteLine(starterKit.WeightKg);    // 1.00
`,
      c`
public abstract record MenuNode(string Title)
{
    public abstract void Render(StringBuilder html, int depth);
}

public sealed record MenuLink(string Title, string Url) : MenuNode(Title)
{
    public override void Render(StringBuilder html, int depth) =>
        html.Append(' ', depth * 2).Append($"<li><a href=\"{Url}\">{WebUtility.HtmlEncode(Title)}</a></li>\n");
}

public sealed record MenuGroup(string Title, IReadOnlyList<MenuNode> Children) : MenuNode(Title)
{
    public override void Render(StringBuilder html, int depth)
    {
        html.Append(' ', depth * 2).Append($"<li>{WebUtility.HtmlEncode(Title)}<ul>\n");
        foreach (var child in Children)
            child.Render(html, depth + 1);         // the composite simply forwards to its children
        html.Append(' ', depth * 2).Append("</ul></li>\n");
    }
}

var menu = new MenuGroup("Coffee", [
    new MenuLink("Beans", "/c/beans"),
    new MenuGroup("Brewing", [new MenuLink("Pour-over", "/c/pour-over"), new MenuLink("Espresso", "/c/espresso")])
]);
`,
      c`
// A rule tree: "free shipping if (subtotal >= 50 AND ships within the EU) OR gold customer"
public interface IShippingRule { bool IsSatisfiedBy(Cart cart); }

public sealed class SubtotalAtLeast(decimal amount) : IShippingRule
{
    public bool IsSatisfiedBy(Cart cart) => cart.Subtotal >= amount;
}
public sealed class ShipsWithinEu : IShippingRule
{
    public bool IsSatisfiedBy(Cart cart) => EuCountries.Contains(cart.Country);
}
public sealed class GoldCustomer : IShippingRule
{
    public bool IsSatisfiedBy(Cart cart) => cart.Customer.Tier == Tier.Gold;
}

// Composites
public sealed class AllOf(params IShippingRule[] rules) : IShippingRule
{
    public bool IsSatisfiedBy(Cart cart) => rules.All(r => r.IsSatisfiedBy(cart));
}
public sealed class AnyOf(params IShippingRule[] rules) : IShippingRule
{
    public bool IsSatisfiedBy(Cart cart) => rules.Any(r => r.IsSatisfiedBy(cart));
}

IShippingRule freeShipping = new AnyOf(
    new AllOf(new SubtotalAtLeast(50m), new ShipsWithinEu()),
    new GoldCustomer());
// Other natural trees: category hierarchies, org charts for approvals, folders, UI components.
`,
      c`
// Safer: Add exists only on the composite. A product can never be asked to hold children,
// but a client must know it has a Bundle before adding to it.
public sealed class Bundle : ICatalogItem
{
    public Bundle Add(ICatalogItem item) { /* ... */ }
}

// More uniform: child management on the component. Clients treat every node alike,
// but leaves have to reject the call at run time.
public interface ICatalogNode
{
    IReadOnlyList<ICatalogNode> Children { get; }
    void Add(ICatalogNode child);
}

public sealed class ProductNode : ICatalogNode
{
    public IReadOnlyList<ICatalogNode> Children => [];
    public void Add(ICatalogNode child) =>
        throw new InvalidOperationException("A product cannot contain other items");
}
// C# code usually picks the safer form; the uniform one suits generic tree editors.
`
    ]
  },

  'decorator': {
    details: [
      "The Decorator pattern attaches additional responsibilities to an object dynamically by wrapping it in another object that implements the same interface. Each decorator does its extra work (checking a cache, logging, retrying, validating) and delegates the core work to the object it wraps. Clients cannot tell whether they hold the real component or a stack of decorators.",
      "### Structure",
      "The **Component** is the interface (`IExchangeRates`). The **ConcreteComponent** does the real work (calling a central bank's rates API). A **Decorator** implements the Component, holds a reference to another Component, and adds behaviour before, after or around the delegated call. Decorators can wrap other decorators, forming a chain.",
      "### One concern each, and order matters",
      "Each decorator should add exactly one concern: caching, logging, metrics, retries, authorization or validation. Small decorators are easy to test in isolation and can be combined in any order, without the class explosion inheritance would cause. The order is part of the design: a cache placed outside a logging decorator returns hits before they reach the logger, so only misses are logged; a retry belongs inside the cache so that real calls are retried, not cache lookups; validation usually goes outermost so bad input is rejected before any work happens.",
      "### Decorators in .NET",
      "Microsoft's DI container has no built-in decoration, but Scrutor's `Decorate<TService, TDecorator>()` adds it, and a factory registration works without libraries. Several framework features are decorator chains: ASP.NET Core middleware wraps the next `RequestDelegate`, `HttpClient` handlers (`DelegatingHandler`) wrap the next handler, MediatR pipeline behaviors wrap the next step, and `Stream` wrappers such as `BufferedStream`, `GZipStream` and `CryptoStream` decorate another stream."
    ],
    examples: [
      c`
// Component
public interface IExchangeRates
{
    Task<decimal> GetRateAsync(string from, string to, CancellationToken ct);
}

// ConcreteComponent: the real work
public sealed class CentralBankRates(HttpClient http) : IExchangeRates { /* calls the rates API */ }

// Decorator: implements the Component and wraps one
public sealed class CachedExchangeRates(IExchangeRates inner, HybridCache cache) : IExchangeRates
{
    public async Task<decimal> GetRateAsync(string from, string to, CancellationToken ct) =>
        await cache.GetOrCreateAsync($"fx:{from}:{to}",
            async token => await inner.GetRateAsync(from, to, token),
            new HybridCacheEntryOptions { Expiration = TimeSpan.FromMinutes(30) },
            cancellationToken: ct);
}

// Callers only ever see IExchangeRates
IExchangeRates rates = new CachedExchangeRates(new CentralBankRates(http), cache);
`,
      c`
public sealed class LoggingExchangeRates(IExchangeRates inner, ILogger<LoggingExchangeRates> logger) : IExchangeRates
{
    public async Task<decimal> GetRateAsync(string from, string to, CancellationToken ct)
    {
        long started = Stopwatch.GetTimestamp();
        decimal rate = await inner.GetRateAsync(from, to, ct);
        logger.LogInformation("Rate {From}/{To} = {Rate} in {ElapsedMs} ms",
            from, to, rate, Stopwatch.GetElapsedTime(started).TotalMilliseconds);
        return rate;
    }
}

public sealed class ValidatingExchangeRates(IExchangeRates inner) : IExchangeRates
{
    private static readonly FrozenSet<string> Supported = new[] { "EUR", "GBP", "USD" }.ToFrozenSet();

    public Task<decimal> GetRateAsync(string from, string to, CancellationToken ct) =>
        Supported.Contains(from) && Supported.Contains(to)
            ? inner.GetRateAsync(from, to, ct)
            : throw new ArgumentException($"Unsupported currency pair {from}/{to}");
}
// One concern per class: each is tested on its own, and they combine in any order.
`,
      c`
// Cache OUTSIDE logging: hits return before reaching the logger, so only misses are logged
IExchangeRates onlyMissesLogged =
    new CachedExchangeRates(new LoggingExchangeRates(centralBank, logger), cache);

// Logging OUTSIDE cache: every call is logged, hits and misses alike
IExchangeRates everythingLogged =
    new LoggingExchangeRates(new CachedExchangeRates(centralBank, cache), logger);

// Rules of thumb: validation outermost (reject bad input before any work),
// retries inside the cache (retry the real call, not a cache lookup).
`,
      c`
// Scrutor: each Decorate wraps the current registration, so the last one is outermost
builder.Services.AddHttpClient<IExchangeRates, CentralBankRates>();
builder.Services.Decorate<IExchangeRates, LoggingExchangeRates>();
builder.Services.Decorate<IExchangeRates, CachedExchangeRates>();     // outermost

// Without a library: a factory registration that builds the chain explicitly
builder.Services.AddHttpClient<CentralBankRates>();
builder.Services.AddScoped<IExchangeRates>(sp =>
    new CachedExchangeRates(
        new LoggingExchangeRates(
            sp.GetRequiredService<CentralBankRates>(),
            sp.GetRequiredService<ILogger<LoggingExchangeRates>>()),
        sp.GetRequiredService<HybridCache>()));
`,
      c`
// A DelegatingHandler decorates the next HttpMessageHandler in the chain
public sealed class CorrelationIdHandler(IHttpContextAccessor accessor) : DelegatingHandler
{
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        if (accessor.HttpContext?.Request.Headers["X-Correlation-ID"] is { Count: > 0 } id)
            request.Headers.TryAddWithoutValidation("X-Correlation-ID", id.ToString());
        return base.SendAsync(request, ct);            // delegate to the wrapped handler
    }
}

builder.Services.AddHttpClient<CarrierClient>()
    .AddHttpMessageHandler<CorrelationIdHandler>()     // outer
    .AddStandardResilienceHandler();                    // inner, closest to the network

// ASP.NET Core middleware and MediatR behaviors are the same idea: each one wraps "next".
`
    ]
  },

  'facade': {
    details: [
      "The Facade pattern provides a single, simplified interface to a set of interfaces in a subsystem. Placing an order might involve stock reservation, payment, invoicing, shipment booking and email confirmation, each with its own API and failure modes. A facade wraps that coordination in one method that matches what clients actually want to do.",
      "### Structure and benefits",
      "The **Facade** knows which subsystem classes handle a request and in what order, delegates to them, and handles the coordination such as compensating when payment fails after stock was reserved. **Subsystem classes** do the real work and know nothing about the facade. **Clients** call the facade instead of orchestrating the subsystem themselves. When three entry points (web checkout, mobile API, phone orders) share one facade, a change in invoicing affects one class instead of three.",
      "### Not a wall",
      "A facade simplifies; it does not have to hide. Specialised callers whose needs the facade does not cover, such as business customers who pay by invoice and ship on pallets, can still use the subsystem classes directly. The facade serves the common case.",
      "### Application services, and the god-facade risk",
      "In layered and clean architectures, application services and use-case handlers are facades: an endpoint calls `CancelOrderHandler.HandleAsync`, which coordinates the domain model, the payment gateway and the stock service. The danger is a facade that keeps growing, with dozens of methods and business rules written directly inside it, turning into a god object. Keep facades thin and focused (one per use case or functional area), and keep business rules in the domain model they coordinate."
    ],
    examples: [
      c`
// Subsystem classes, each with its own API and failure modes
//   StockService, IPaymentGateway, InvoiceGenerator, ShipmentService, IEmailSender

// Facade: one method for the common workflow
public sealed class CheckoutFacade(
    StockService stock, IPaymentGateway payments, InvoiceGenerator invoices,
    ShipmentService shipments, IEmailSender email)
{
    public async Task<CheckoutResult> PlaceOrderAsync(Order order, string cardToken, CancellationToken ct)
    {
        await stock.ReserveAsync(order.Lines, order.Id, ct);

        var payment = await payments.ChargeAsync(order.Total, cardToken, $"order-{order.Id}", ct);
        if (!payment.Succeeded)
        {
            await stock.ReleaseAsync(order.Id, ct);                 // coordination lives here
            return CheckoutResult.PaymentDeclined(payment.DeclineReason);
        }

        var invoice = await invoices.CreateAsync(order, payment, ct);
        var shipment = await shipments.BookAsync(order, ct);
        await email.SendOrderConfirmationAsync(order, invoice, shipment, ct);
        return CheckoutResult.Success(invoice.Number, shipment.TrackingNumber);
    }
}
`,
      c`
// Three entry points, one dependency each: none of them knows the five subsystems
app.MapPost("/api/checkout", (CheckoutRequest req, CheckoutFacade checkout, CancellationToken ct) =>
    checkout.PlaceOrderAsync(req.ToOrder(), req.CardToken, ct));

app.MapPost("/api/mobile/orders", (MobileOrderRequest req, CheckoutFacade checkout, CancellationToken ct) =>
    checkout.PlaceOrderAsync(req.ToOrder(), req.PaymentToken, ct));

public sealed class PhoneOrderService(CheckoutFacade checkout) { /* used by the call-centre app */ }

// When invoicing changes (say, e-invoices for EU businesses), only CheckoutFacade and the
// invoicing subsystem change; the three entry points do not.
`,
      c`
// The facade covers the common path; specialised callers still use the subsystem directly
public sealed class BusinessOrderService(StockService stock, InvoiceGenerator invoices, ShipmentService shipments)
{
    // Business customers pay by invoice within 30 days and receive pallet shipments:
    // no card payment, different invoice terms. The checkout facade does not fit, so this
    // service uses only the parts it needs.
    public async Task PlaceAsync(Order order, CancellationToken ct)
    {
        await stock.ReserveAsync(order.Lines, order.Id, ct);
        await invoices.CreateAsync(order, InvoiceTerms.Net30, ct);
        await shipments.BookPalletAsync(order, ct);
    }
}
`,
      c`
// A use-case handler is a facade over the domain model and infrastructure
public sealed class CancelOrderHandler(
    IOrderRepository orders, IPaymentGateway payments, StockService stock, TimeProvider clock)
{
    public async Task<CancelResult> HandleAsync(int orderId, string reason, CancellationToken ct)
    {
        var order = await orders.GetAsync(orderId, ct);
        if (order is null) return CancelResult.NotFound;

        var result = order.Cancel(reason, clock.GetUtcNow());   // the rule lives in the domain
        if (result != CancelResult.Cancelled) return result;

        await payments.RefundAsync(order.PaymentId, order.Total, ct);
        await stock.ReleaseAsync(order.Id, ct);
        await orders.SaveAsync(order, ct);
        return result;
    }
}
// The endpoint calls one method and never touches the payment gateway or the stock service.
`,
      c`
// A facade that grew into a god object: every feature added a method, then a rule
public sealed class ShopFacade(/* fourteen dependencies */)
{
    public Task PlaceOrderAsync(Order order, CancellationToken ct) { /* ... */ }
    public Task CancelOrderAsync(int orderId, CancellationToken ct) { /* ... */ }
    public Task ApplyCouponAsync(int cartId, string code) { /* coupon rules written in here */ }
    public Task RecalculateLoyaltyAsync(string customerId) { /* loyalty rules written in here */ }
    public Task ExportAccountingAsync(DateOnly month) { /* ... */ }
    // ...and forty more
}
// Keep facades thin and focused, one per use case or area, and keep the rules in the domain.
`
    ]
  },

  'flyweight': {
    details: [
      "The Flyweight pattern reduces memory use by sharing objects that many clients would otherwise duplicate. It splits an object's state into **intrinsic** state, which is the same across many uses and can be shared, and **extrinsic** state, which varies per use and is kept by the client or passed in. Thousands of order lines can point at one shared description of a product instead of each holding its own copy.",
      "### Structure",
      "The **Flyweight** holds the shared, intrinsic state (product name, image URL, category, weight). The **FlyweightFactory** creates and caches flyweights, returning the existing instance for a key instead of creating a new one. The **Client** keeps the extrinsic state (quantity, price paid, order id) and a reference to the flyweight.",
      "### Where it helps",
      "Flyweight pays off when a very large number of objects repeat a small set of values: glyph objects in a text editor, tiles in a game map, product details in a large report, or repeated string values such as country codes and statuses when parsing millions of CSV rows. .NET's string interning is a built-in flyweight for strings, though `string.Intern` is process-wide and never releases entries, so a local pool (or CommunityToolkit's `StringPool`) is usually preferable.",
      "### Rules and trade-offs",
      "Flyweights must be immutable, since many clients share each instance and a change made by one would appear everywhere; records with init-only members are a natural fit. The pattern trades memory for a lookup per use and the complexity of a cache that must be kept consistent. Measure first: for a page showing twenty order lines it is complexity for nothing, while for millions of rows it can turn hundreds of megabytes into kilobytes."
    ],
    examples: [
      c`
// Flyweight: shared, immutable intrinsic state
public sealed record ProductInfo(string Sku, string Name, string ImageUrl, string Category, decimal WeightKg);

// FlyweightFactory: returns the shared instance for each key
public sealed class ProductInfoCache(Func<string, ProductInfo> load)
{
    private readonly ConcurrentDictionary<string, ProductInfo> _bySku = new();
    public ProductInfo Get(string sku) => _bySku.GetOrAdd(sku, load);
}

// Client objects keep the extrinsic state and point at the shared flyweight
public sealed record ReportLine(ProductInfo Product, int Quantity, decimal UnitPrice, DateOnly OrderedOn);

// A yearly sales report: 2 million lines but only 800 distinct products, so
// 800 ProductInfo objects instead of 2 million copies of names, URLs and categories.
`,
      c`
// Parsing a large order export: "Country" and "Status" repeat a few values over millions of rows,
// but ToString() allocates a new string for every row
string status = line[fields[5]].ToString();             // a new "Delivered" string per row

// A local pool shares one instance per distinct value
public sealed class StringPoolCache
{
    private readonly Dictionary<string, string> _pool = new(StringComparer.Ordinal);

    public string Get(ReadOnlySpan<char> value)
    {
        var lookup = _pool.GetAlternateLookup<ReadOnlySpan<char>>();   // .NET 9: no string to look up
        if (lookup.TryGetValue(value, out string? existing)) return existing;

        string created = value.ToString();
        _pool[created] = created;
        return created;
    }
}
// string.Intern does this process-wide but never frees its entries;
// CommunityToolkit.HighPerformance's StringPool is a ready-made, bounded alternative.
`,
      c`
// A mutable flyweight is a shared-state bug waiting to happen
public sealed class MutableProductInfo { public string Name { get; set; } = ""; }

MutableProductInfo info = cache.Get("BEANS-1KG");
info.Name += " (gift wrapped)";     // every report line for this product now says "gift wrapped"

// Immutable records make that mistake impossible: derive a new value instead
ProductInfo shared = productCache.Get("BEANS-1KG");
string label = $"{shared.Name} (gift wrapped)";
`,
      { lang: 'text', src: c`
Yearly sales report: 2,000,000 order lines, 800 distinct products (illustrative sizes)

                    product objects        memory for product data
Copy per line       2,000,000              ~2,000,000 x 200 bytes = ~400 MB
Flyweight           800                    ~800 x 200 bytes       = ~160 KB
                    + a dictionary lookup per line, and a cache to keep consistent

Worth it for large, repetitive data sets. For a page of 20 order lines it is just extra code.
` }
    ]
  },

  'proxy': {
    details: [
      "The Proxy pattern provides a surrogate or placeholder for another object to control access to it. The proxy implements the same interface as the real object, so clients use it without knowing, and it decides when, whether and how calls reach the real subject.",
      "### Structure and kinds",
      "The **Subject** is the shared interface, the **RealSubject** does the actual work, and the **Proxy** holds or creates the real subject and forwards calls under its own conditions. Common kinds: a **virtual proxy** delays creating an expensive object until it is used (render the invoice PDF only when someone downloads it); a **protection proxy** checks permissions before forwarding; a **remote proxy** makes a network service look like a local object; a **caching proxy** returns stored results for repeated requests.",
      "### Proxy versus Decorator",
      "Proxies and decorators have the same structure: both implement an interface and hold an instance of it. The difference is intent. A decorator adds behaviour, and clients often compose decorator stacks themselves. A proxy controls access to the real object, frequently creating or locating it itself, and clients usually do not know a proxy is involved. Caching sits on the boundary and is described both ways.",
      "### Generated proxies in .NET",
      "Many .NET libraries generate proxies for you. Mocking libraries such as NSubstitute and Moq create proxy classes at run time with Castle DynamicProxy. EF Core's lazy-loading proxies subclass entities and override virtual navigation properties so data loads on first access. Refit, gRPC and WCF clients are remote proxies generated from interfaces or contracts. The BCL's `DispatchProxy` lets you build simple interface proxies yourself."
    ],
    examples: [
      c`
// Subject
public interface IInvoiceDocument
{
    Task<byte[]> GetPdfAsync(CancellationToken ct);
}

// RealSubject: expensive (renders a PDF from the order data)
public sealed class RenderedInvoice(Order order, IPdfRenderer renderer) : IInvoiceDocument
{
    public Task<byte[]> GetPdfAsync(CancellationToken ct) => renderer.RenderInvoiceAsync(order, ct);
}

// Virtual proxy: same interface; creates and renders the real invoice only when first needed
public sealed class LazyInvoice(Func<IInvoiceDocument> create) : IInvoiceDocument
{
    private byte[]? _pdf;

    public async Task<byte[]> GetPdfAsync(CancellationToken ct) =>
        _pdf ??= await create().GetPdfAsync(ct);
}

// The order page lists 50 invoices; only the one the customer downloads is ever rendered
IInvoiceDocument invoice = new LazyInvoice(() => new RenderedInvoice(order, renderer));
`,
      c`
// Protection proxy: same interface, checks permissions before forwarding
public sealed class AuthorizedInvoices(IInvoiceStore inner, ICurrentUser user) : IInvoiceStore
{
    public async Task<byte[]> GetPdfAsync(int orderId, CancellationToken ct)
    {
        string ownerId = await inner.GetOwnerIdAsync(orderId, ct);
        if (ownerId != user.CustomerId && !user.IsInRole("support"))
            throw new UnauthorizedAccessException($"Invoice {orderId} belongs to another customer");

        return await inner.GetPdfAsync(orderId, ct);
    }

    public Task<string> GetOwnerIdAsync(int orderId, CancellationToken ct) => inner.GetOwnerIdAsync(orderId, ct);
}
// Virtual proxy: creates the expensive object on first use (previous example).
// Remote proxy: looks local but talks to the network (a Refit or gRPC client).
// Caching proxy: returns stored results for repeated requests.
`,
      c`
// Identical structure: both implement the interface and hold the real object.

// Decorator: ADDS behaviour; the client composes the stack knowingly
IExchangeRates rates = new LoggingExchangeRates(new CentralBankRates(http), logger);

// Proxy: CONTROLS ACCESS to the real object, often creating it itself;
// the client just receives an IInvoiceDocument and never knows
IInvoiceDocument invoice = new LazyInvoice(() => new RenderedInvoice(order, renderer));
`,
      c`
// Mocking: NSubstitute generates a proxy class implementing the interface at run time
var payments = Substitute.For<IPaymentGateway>();

// EF Core lazy loading: entities are subclassed by generated proxies whose virtual
// navigation getters query the database on first access
builder.Services.AddDbContext<ShopDb>(o => o.UseNpgsql(connectionString).UseLazyLoadingProxies());
public class Order
{
    public int Id { get; set; }
    public virtual Customer Customer { get; set; } = null!;   // must be virtual for the proxy
}

// Remote proxies: Refit and gRPC generate classes that turn method calls into network calls
Shipment shipment = await carrierApi.GetShipmentAsync("3SABC1234567", ct);

// System.Reflection.DispatchProxy builds simple interface proxies by hand
`
    ]
  }
});
