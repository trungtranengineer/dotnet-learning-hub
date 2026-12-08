DN.deepDive({
  'srp': {
    details: [
      "The Single Responsibility Principle, the S in SOLID, is usually quoted as 'a class should have one reason to change'. Robert C. Martin later clarified the intent: a module should be responsible to one actor, meaning one group of people whose requests drive changes. It is about separating concerns that change for different reasons, not about making every class tiny.",
      "### Why it matters",
      "When code serving different stakeholders lives in one class, a change requested by one group can break behaviour another group relies on. A tax rule change made for the finance team ships in the same edit as the email template the marketing team cares about; the class grows, merge conflicts multiply, and tests must set up everything to check anything. Separating responsibilities localises change: finance changes touch the tax code, marketing changes touch the templates.",
      "### Recognising violations",
      "Common signals are names with 'And', 'Manager', 'Processor' or 'Helper' that do not say what the class is responsible for; constructors with many unrelated dependencies (a database, an SMTP client, a PDF renderer and a payment gateway); methods that mix levels, such as business rules next to SQL and HTML; and version history showing that unrelated features keep editing the same file.",
      "### Finding the right size",
      "Split along concerns that genuinely vary independently: calculation, persistence, notification, formatting, integration with a particular external system. Do not split further than that. Three tiny classes that always change together, are always used together and only make sense together are one responsibility spread across three files, which adds indirection without reducing coupling. Cohesion is the counterweight to SRP: keep together what changes together."
    ],
    examples: [
      c`
// One class, three groups of people asking for changes
public sealed class InvoiceService
{
    public decimal CalculateVat(Invoice invoice) { /* ... */ }   // Finance: "Belgian VAT rules changed"
    public byte[] RenderPdf(Invoice invoice) { /* ... */ }        // Brand team: "new logo and layout"
    public Task EmailAsync(Invoice invoice) { /* ... */ }         // Marketing: "add a discount banner"
}
// Three methods are not the problem. Three unrelated reasons to edit the same class are:
// a finance change can now break the PDF layout in the same deploy.
`,
      c`
public sealed class OrderManager(            // "Manager": the name says nothing about its job
    ShopDb db,
    IPaymentGateway payments,
    ISmtpClient smtp,
    IPdfRenderer pdf,
    IWarehouseApi warehouse,
    IExchangeRateClient rates,
    IConfiguration config,
    ILogger<OrderManager> logger)            // eight unrelated dependencies
{
    public Task PlaceOrderAndSendInvoiceAsync(Cart cart, CancellationToken ct) { /* ... */ }   // "And"
    public Task SyncWarehouseStockAsync(CancellationToken ct) { /* ... */ }
    public Task<decimal> ConvertCurrencyAsync(decimal amount, string to) { /* ... */ }
}
// git log --oneline -- src/Shop/OrderManager.cs shows commits for checkout, invoicing,
// warehouse integration and currency support: every feature edits this one file.
`,
      c`
public sealed class CheckoutService(
    OrderPricing pricing, IPaymentGateway payments, IOrderRepository orders, IOrderNotifier notifier)
{
    public async Task<Order> CheckoutAsync(Cart cart, string cardToken, CancellationToken ct)
    {
        var order = Order.From(cart, pricing.Price(cart));          // calculation
        await payments.ChargeAsync(order.Total, cardToken, ct);      // integration
        await orders.AddAsync(order, ct);                            // persistence
        await notifier.OrderPlacedAsync(order, ct);                  // notification
        return order;
    }
}

public sealed class OrderPricing { public PriceBreakdown Price(Cart cart) { /* pure, unit tested */ } }
public sealed class InvoicePdf { public byte[] Render(Invoice invoice) { /* formatting only */ } }
`,
      c`
// Over-split: three classes that always change together, for one small rule
public sealed class DiscountEligibilityChecker { public bool IsEligible(Customer c) => c.CompletedOrders >= 5; }
public sealed class DiscountPercentageProvider { public decimal Percentage() => 0.05m; }
public sealed class DiscountApplier(DiscountEligibilityChecker check, DiscountPercentageProvider percent)
{
    public decimal Apply(Customer c, decimal total) => check.IsEligible(c) ? total * (1 - percent.Percentage()) : total;
}

// One cohesive class is easier to read, test and change
public sealed class LoyaltyDiscount
{
    private const int MinimumOrders = 5;
    private const decimal Rate = 0.05m;

    public decimal Apply(Customer customer, decimal total) =>
        customer.CompletedOrders >= MinimumOrders ? total * (1 - Rate) : total;
}
`
    ]
  },

  'ocp': {
    details: [
      "The Open/Closed Principle says software entities should be open for extension but closed for modification: you should be able to add new behaviour by adding code, not by editing code that already works and is already tested. In practice it means identifying the points where behaviour varies and putting an abstraction there, so new variants plug in without touching the code that uses them.",
      "### How it is achieved",
      "The usual tools are polymorphism (an interface or abstract base with several implementations), the strategy pattern (choosing an implementation at run time), plugins discovered through dependency injection, events that let new handlers react without changing the publisher, and decorators that add behaviour around an existing component. A checkout that asks every registered `IShippingRateProvider` for a quote can support a new carrier with a new class and a registration line.",
      "### Where to apply it",
      "Every extension point has a cost: more types, more indirection, harder navigation. Creating them for variation that never happens is over-engineering. Apply OCP where variation is real or clearly coming: payment methods, carriers, export formats, pricing rules that change often. A good heuristic is to write the straightforward code first and introduce the abstraction when the second or third variant arrives, guided by how the code actually needed to change.",
      "### The switch question",
      "A `switch` on type or kind that is repeated in several places is the classic smell OCP addresses: every new case means finding and editing all of them, and missing one is a bug. Moving the varying behaviour into the types themselves fixes that. A single switch over a truly fixed set of cases, such as the statuses of a regulated business process, is different: a switch expression keeps the logic visible in one place, and compiler warnings can flag unhandled cases."
    ],
    examples: [
      c`
public interface IShippingRateProvider
{
    string Carrier { get; }
    Task<decimal> QuoteAsync(Parcel parcel, CancellationToken ct);
}

public sealed class StandardPostRates(HttpClient http) : IShippingRateProvider { /* ... */ }
public sealed class ExpressCourierRates(HttpClient http) : IShippingRateProvider { /* ... */ }

// Closed for modification: a new carrier never changes this class
public sealed class ShippingQuoter(IEnumerable<IShippingRateProvider> providers)
{
    public async Task<IReadOnlyList<Quote>> QuoteAllAsync(Parcel parcel, CancellationToken ct) =>
        await Task.WhenAll(providers.Select(async p => new Quote(p.Carrier, await p.QuoteAsync(parcel, ct))));
}

// Open for extension: add a class and one registration
builder.Services.AddHttpClient<IShippingRateProvider, StandardPostRates>();
builder.Services.AddHttpClient<IShippingRateProvider, ExpressCourierRates>();
`,
      c`
// Speculative: extension points "in case", each with exactly one implementation for five years
public interface IOrderNumberGeneratorFactory { IOrderNumberGenerator Create(OrderNumberStrategy strategy); }
public interface IOrderNumberFormatter { string Format(long sequence); }
public interface IOrderNumberPrefixProvider { string Prefix(); }

// Real variation: payment methods were added three times last year, so the abstraction pays off here
public interface IPaymentMethod
{
    string Code { get; }                          // "card", "bank-transfer", "pay-later"
    Task<PaymentResult> PayAsync(Order order, CancellationToken ct);
}
`,
      c`
// The same switch in three places: a new payment type means finding and editing all of them
decimal Fee(Payment p) => p switch { CardPayment => p.Amount * 0.015m, BankTransfer => 0.35m, _ => 0m };
string Label(Payment p) => p switch { CardPayment c => $"Card ending {c.Last4}", BankTransfer => "Bank transfer", _ => "Other" };
bool CanRefund(Payment p) => p switch { CardPayment => true, BankTransfer => true, _ => false };

// Polymorphism: each type carries its own behaviour, and a new type is just a new class
public abstract record Payment(decimal Amount)
{
    public abstract decimal Fee { get; }
    public abstract string Label { get; }
    public abstract bool CanRefund { get; }
}

public sealed record CardPayment(decimal Amount, string Last4) : Payment(Amount)
{
    public override decimal Fee => Amount * 0.015m;
    public override string Label => $"Card ending {Last4}";
    public override bool CanRefund => true;
}
`,
      c`
// The order lifecycle is fixed by the business process and handled in one place:
// one switch expression is clearer than a class per status
public enum OrderStatus { Pending, Paid, Shipped, Delivered, Cancelled }

public static string CustomerMessage(OrderStatus status) => status switch
{
    OrderStatus.Pending => "We are waiting for your payment",
    OrderStatus.Paid => "Your order is being prepared",
    OrderStatus.Shipped => "Your order is on its way",
    OrderStatus.Delivered => "Your order has been delivered",
    OrderStatus.Cancelled => "Your order was cancelled",
};

// .editorconfig:
//   dotnet_diagnostic.CS8524.severity = none    (values outside the named members)
//   dotnet_diagnostic.CS8509.severity = error   (a named member is not handled)
// Adding OrderStatus.Refunded now breaks the build until this switch handles it.
`
    ]
  },

  'lsp': {
    details: [
      "The Liskov Substitution Principle, named after Barbara Liskov, says that objects of a subtype must be usable anywhere the base type is expected without breaking the program. Inheritance and interface implementation are promises: code written against `IRefundGateway` assumes any implementation honours the same contract, and a subtype that surprises it introduces bugs far from the subtype itself.",
      "### Contracts, not just signatures",
      "The compiler checks that method signatures match; it cannot check behaviour. A subtype must not **strengthen preconditions** (accept less: only full refunds where the contract allows partial ones), must not **weaken postconditions** (promise less: return null where the contract promises an id), and must preserve invariants of the base type. Throwing `NotSupportedException` from an inherited member is the most visible symptom.",
      "### Classic and real examples",
      "The textbook counterexample is `Square : Rectangle`: mathematically a square is a rectangle, but if a rectangle's width and height can be set independently, a square that keeps them equal breaks code that sets one and expects the other unchanged. The same mistake appears in business code whenever 'is a' in the domain is translated directly into inheritance, such as a product bundle whose price setter silently does nothing. The BCL's `ReadOnlyCollection<T>` implements `IList<T>` and throws on `Add`, a compromise from .NET's early design that later motivated `IReadOnlyList<T>` and `IReadOnlyCollection<T>`.",
      "### Fixing violations",
      "If a type cannot honour a contract, it should not claim to. Split the contract into separate capabilities (`IPaymentMethod` and `IRefundable`), so each type implements only what it truly supports and callers ask for the capability they need. Prefer composition, or sibling types under a smaller common abstraction, over forcing a subtype relationship that only holds in everyday language."
    ],
    examples: [
      c`
public interface IRefundGateway
{
    // Contract: refunds any amount up to the captured total and returns the refund id (never null)
    Task<string> RefundAsync(string paymentId, decimal amount, CancellationToken ct);
}

// Strengthened precondition: demands more than the contract allows (full refunds only)
public sealed class GiftCardRefunds : IRefundGateway
{
    public Task<string> RefundAsync(string paymentId, decimal amount, CancellationToken ct) =>
        amount != CapturedAmount(paymentId)
            ? throw new NotSupportedException("Gift cards can only be refunded in full")
            : RefundInFullAsync(paymentId, ct);
}

// Weakened postcondition: promises less than the contract (null instead of an id)
public sealed class LegacyBankRefunds : IRefundGateway
{
    public Task<string> RefundAsync(string paymentId, decimal amount, CancellationToken ct) =>
        Task.FromResult<string>(null!);   // "queued, no id yet": code that stores the id fails later
}
`,
      c`
// The classic: a square "is a" rectangle in geometry, but not in code
Rectangle r = new Square();
r.Width = 4;
r.Height = 5;                // Square's setter also sets Width to 5
// Code written for Rectangle expects an area of 20 and gets 25.

// The same mistake in a shop: a bundle "is a" product, until someone changes its price
public class Product
{
    public virtual decimal Price { get; set; }
}

public sealed class Bundle : Product
{
    public List<Product> Items { get; } = [];
    public override decimal Price
    {
        get => Items.Sum(i => i.Price) * 0.9m;
        set { }                                 // silently ignores the new price
    }
}
// A "raise all prices by 5%" job runs p.Price *= 1.05m, and bundles quietly keep their old price.
`,
      c`
IList<string> skus = new ReadOnlyCollection<string>(["BEANS-1KG", "FILTER-100"]);
skus.Add("MUG-WHITE");
// Compiles, then throws NotSupportedException: Collection is read-only.

// IReadOnlyList<T> describes the real capability, so the mistake cannot compile
IReadOnlyList<string> readOnlySkus = new ReadOnlyCollection<string>(["BEANS-1KG", "FILTER-100"]);
// readOnlySkus.Add("MUG-WHITE");   // error CS1061: no Add method

// Return IReadOnlyList<T> from APIs that do not want callers to modify the list.
`,
      c`
// Not every payment method supports refunds, so none of them has to pretend
public interface IPaymentMethod
{
    Task<PaymentResult> ChargeAsync(Money amount, CancellationToken ct);
}

public interface IRefundable
{
    Task<RefundResult> RefundAsync(string paymentId, Money amount, CancellationToken ct);
}

public sealed class CardPayments : IPaymentMethod, IRefundable { /* ... */ }
public sealed class CashOnDelivery : IPaymentMethod { /* no refund method to fake */ }

// Callers ask for the capability they need
if (method is IRefundable refundable)
    await refundable.RefundAsync(paymentId, amount, ct);
else
    await support.CreateManualRefundTaskAsync(orderId, amount, ct);
`
    ]
  },

  'isp': {
    details: [
      "The Interface Segregation Principle says that no client should be forced to depend on methods it does not use. Large, general-purpose interfaces couple every consumer to every method: when one method changes, all consumers are affected, test doubles must implement everything, and implementations that only support part of the interface end up throwing `NotImplementedException`.",
      "### Design interfaces from the consumer's side",
      "Instead of one interface describing everything a class can do, define interfaces around what a particular caller needs. A nightly invoicing job needs 'orders that were delivered but not yet invoiced', not the twenty methods of `IOrderService`. Small, role-based interfaces make dependencies explicit, make test fakes trivial, and make it obvious from a constructor what a class actually uses.",
      "### One implementation, several roles",
      "Segregating interfaces does not mean multiplying classes. A single `OrderRepository` can implement `IOrderReader`, `IOrderWriter` and `IOrdersToInvoice`, and dependency injection can expose the same instance under each interface. Consumers stay decoupled from each other even though the implementation is shared.",
      "### Reads and writes",
      "A common, valuable application is splitting read and write responsibilities, the idea behind CQRS. Readers return DTOs from untracked projections and could later move to a read replica or a cache; writers load full aggregates, enforce invariants and save changes. Endpoints that only display data never receive the ability to modify it, and each side can evolve and be optimised separately."
    ],
    examples: [
      c`
public interface IOrderService
{
    Task<Order?> GetAsync(int id, CancellationToken ct);
    Task<IReadOnlyList<Order>> SearchAsync(OrderSearch search, CancellationToken ct);
    Task<Order> PlaceAsync(Cart cart, CancellationToken ct);
    Task CancelAsync(int id, CancellationToken ct);
    Task<byte[]> ExportCsvAsync(DateOnly from, DateOnly to, CancellationToken ct);
    Task RecalculateLoyaltyAsync(CancellationToken ct);
}

// The read-only reporting implementation is forced to stub what it cannot do
public sealed class ReportingOrderService : IOrderService
{
    public Task<Order> PlaceAsync(Cart cart, CancellationToken ct) => throw new NotSupportedException();
    public Task CancelAsync(int id, CancellationToken ct) => throw new NotSupportedException();
    public Task RecalculateLoyaltyAsync(CancellationToken ct) => throw new NotSupportedException();
    // ...and every consumer and every test fake changes whenever a method is added.
}
`,
      c`
// The invoicing job needs exactly one thing, so it asks for exactly one thing
public interface IOrdersToInvoice
{
    Task<IReadOnlyList<Order>> DeliveredButNotInvoicedAsync(CancellationToken ct);
}

public sealed class InvoiceJob(IOrdersToInvoice orders, IInvoiceSender sender)
{
    public async Task RunAsync(CancellationToken ct)
    {
        foreach (var order in await orders.DeliveredButNotInvoicedAsync(ct))
            await sender.SendAsync(order, ct);
    }
}
// The test fake is one method long, and checkout changes never touch this job.
`,
      c`
public sealed class OrderRepository(ShopDb db) : IOrderReader, IOrderWriter, IOrdersToInvoice
{
    // one class, three roles
}

// One instance per request, exposed under each interface
builder.Services.AddScoped<OrderRepository>();
builder.Services.AddScoped<IOrderReader>(sp => sp.GetRequiredService<OrderRepository>());
builder.Services.AddScoped<IOrderWriter>(sp => sp.GetRequiredService<OrderRepository>());
builder.Services.AddScoped<IOrdersToInvoice>(sp => sp.GetRequiredService<OrderRepository>());
`,
      c`
public interface IOrderReader
{
    Task<OrderDetailsDto?> GetDetailsAsync(int id, CancellationToken ct);
    Task<IReadOnlyList<OrderSummaryDto>> ListForCustomerAsync(string customerId, int page, CancellationToken ct);
}

public interface IOrderWriter
{
    Task<Order?> LoadAsync(int id, CancellationToken ct);    // full aggregate, tracked
    void Add(Order order);
    Task SaveChangesAsync(CancellationToken ct);
}

// Readers: AsNoTracking projections to DTOs, ready to move to a read replica or cache later.
// Writers: tracked aggregates that enforce invariants.
// The "My orders" endpoint receives IOrderReader and cannot modify anything.
`
    ]
  },

  'dip': {
    details: [
      "The Dependency Inversion Principle states that high-level modules (business policy) should not depend on low-level modules (details such as databases, SDKs and file systems); both should depend on abstractions, and abstractions should not depend on details. It is the principle behind Clean, Hexagonal and Onion architectures, which all keep business rules independent of infrastructure.",
      "### What is inverted",
      "In a naive layered design, the application layer references the infrastructure project because it calls the payment SDK through it, so dependencies point from policy to detail. With DIP, the application layer defines the abstraction it needs, `IPaymentGateway`, in its own terms, and the infrastructure project references the application layer to implement it. Source-code dependencies now point towards the business rules, the opposite of the flow of control at run time. Ownership of the interface is the key: it belongs to the consumer.",
      "### Principle, technique, tool",
      "DIP is a design principle about the direction of dependencies. **Dependency injection** is a technique for supplying a class with its dependencies from outside, through constructor parameters for example. A **DI container** such as `Microsoft.Extensions.DependencyInjection` is a tool that automates that wiring for a whole application. You can follow DIP with manual wiring, and you can use a container while still violating DIP.",
      "### When not to abstract",
      "Abstractions are worth it at boundaries: external systems, I/O, time, randomness, and places where implementations genuinely vary or must be replaced in tests. Pure functions, calculations and value objects have no side effects to isolate; wrapping them in interfaces adds indirection and makes code harder to follow without making it more flexible or testable. Test them directly."
    ],
    examples: [
      c`
// Shop.Application: the business logic depends on an abstraction it defines, in its own terms
public interface IPaymentGateway
{
    Task<PaymentResult> ChargeAsync(Money amount, string cardToken, string idempotencyKey, CancellationToken ct);
}

public sealed class CheckoutService(IPaymentGateway payments, IOrderRepository orders) { /* ... */ }

// Shop.Infrastructure: the only project that references the Stripe SDK
public sealed class StripePaymentGateway(PaymentIntentService intents) : IPaymentGateway
{
    public async Task<PaymentResult> ChargeAsync(Money amount, string cardToken, string idempotencyKey, CancellationToken ct)
    {
        var intent = await intents.CreateAsync(new PaymentIntentCreateOptions
        {
            Amount = (long)(amount.Value * 100),          // the SDK wants minor units
            Currency = amount.Currency.ToLowerInvariant(),
            PaymentMethod = cardToken,
            Confirm = true
        }, new RequestOptions { IdempotencyKey = idempotencyKey }, ct);

        return intent.Status == "succeeded"
            ? PaymentResult.Success(intent.Id)
            : PaymentResult.Declined(intent.Status);
    }
}
`,
      { lang: 'text', src: c`
Without inversion: the policy depends on the detail
  Shop.Application  --references-->  Shop.Infrastructure
                                     (IPaymentGateway and StripePaymentGateway both live here)

With inversion: the detail depends on the policy
  Shop.Application                   <--references--  Shop.Infrastructure
  (CheckoutService, IPaymentGateway)                  (StripePaymentGateway : IPaymentGateway)

  Shop.Api (composition root) references both and registers
  IPaymentGateway -> StripePaymentGateway.
` },
      c`
// DIP (principle): CheckoutService depends on IPaymentGateway, an abstraction its layer owns
public sealed class CheckoutService(IPaymentGateway payments) { /* ... */ }

// DI (technique): the dependency is passed in from outside; plain C# is enough
var checkout = new CheckoutService(new FakePaymentGateway());   // in a unit test

// Container (tool): automates the same wiring for the whole application
builder.Services.AddScoped<IPaymentGateway, StripePaymentGateway>();
builder.Services.AddScoped<CheckoutService>();
`,
      c`
// Unnecessary: an interface with one implementation and no I/O, added "for testability"
public interface IVatCalculator { decimal Vat(decimal net, decimal rate); }
public sealed class VatCalculator : IVatCalculator
{
    public decimal Vat(decimal net, decimal rate) => Math.Round(net * rate, 2);
}

// Pure logic and value objects: use them directly, and test them directly
public static class Vat
{
    public static decimal For(decimal net, decimal rate) =>
        Math.Round(net * rate, 2, MidpointRounding.AwayFromZero);
}
public readonly record struct Money(decimal Value, string Currency);

// Abstract what crosses a boundary or varies: payments, email, the clock, file storage.
`
    ]
  },

  'dry-kiss-yagni': {
    details: [
      "DRY (Don't Repeat Yourself), KISS (Keep It Simple) and YAGNI (You Aren't Gonna Need It) are three short heuristics that pull in useful directions: avoid maintaining the same knowledge in several places, prefer the simplest design that works, and do not build for requirements you do not have. Each is easy to misapply when followed mechanically.",
      "### DRY is about knowledge",
      "The original formulation in The Pragmatic Programmer says every piece of knowledge should have a single, authoritative representation. The return window and the review window may both be 30 days today, but they are different business decisions owned by different people; merging them into one constant or method because the text matches couples rules that will diverge. Conversely, the VAT rate for the Netherlands should exist in exactly one place, even if it is used in very different-looking code. The **rule of three** helps: tolerate duplication once or twice, and extract when a third occurrence shows what the shared concept really is.",
      "### KISS",
      "Simple designs are easier to understand, test, debug and change. Prefer plain methods to frameworks, a list to a custom collection, a function to an inheritance hierarchy, and a direct call to a message bus, until the problem actually needs more. Simplicity is not the same as being quick to write: a clear, well-named design often takes more thought than a clever one.",
      "### YAGNI and balance",
      "Speculative generality, such as plugin systems, configuration switches for behaviour nobody asked for, or multi-tenancy for a single customer, costs time now, adds code that must be tested and maintained, and often turns out to be the wrong abstraction when the real need arrives. Build for today's requirements in a way that is easy to change. These heuristics are not laws: a requirement that is known and scheduled, such as a signed contract to launch in a second currency next quarter, is not speculative, and designing for it is simply good planning."
    ],
    examples: [
      { src: c`
// These look identical today...
public static bool CanReturn(Order o, DateTimeOffset now) => now - o.DeliveredAt <= TimeSpan.FromDays(30);
public static bool CanReview(Order o, DateTimeOffset now) => now - o.DeliveredAt <= TimeSpan.FromDays(30);

// ...so someone "removes the duplication":
public static bool WithinWindow(Order o, DateTimeOffset now) => now - o.DeliveredAt <= TimeSpan.FromDays(30);
// Next month marketing extends reviews to 90 days, and the legal return window silently changes too.

// Different owners and reasons to change mean different knowledge: keep them separate
private static readonly TimeSpan ReturnWindow = TimeSpan.FromDays(30);   // returns policy (legal)
private static readonly TimeSpan ReviewWindow = TimeSpan.FromDays(30);   // marketing decision
` },
      c`
// 1st time: CSV export of orders, written inline.
// 2nd time: CSV export of customers, similar: copy, adjust, and note the similarity.
// 3rd time: products. Now the shared concept is clear (header, escaping, culture), so extract it.
public static class Csv
{
    public static async Task WriteAsync<T>(TextWriter writer, IEnumerable<T> rows,
        IReadOnlyList<(string Header, Func<T, object?> Value)> columns)
    {
        await writer.WriteLineAsync(string.Join(';', columns.Select(c => c.Header)));
        foreach (var row in rows)
            await writer.WriteLineAsync(string.Join(';',
                columns.Select(c => Escape(Convert.ToString(c.Value(row), CultureInfo.InvariantCulture)))));
    }

    private static string Escape(string? value) =>
        value is null ? "" :
        value.IndexOfAny([';', '"', '\n']) >= 0 ? $"\"{value.Replace("\"", "\"\"")}\"" : value;
}
`,
      c`
// A framework for a 15-line problem
public interface IDiscountRule { int Priority { get; } bool Applies(Cart cart); decimal Apply(Cart cart); }
public sealed class DiscountRuleEngine(IEnumerable<IDiscountRule> rules) { /* ordering, chaining, stop flags... */ }

// Simple: the three discounts the business actually has, readable top to bottom
public static decimal Discount(Cart cart)
{
    if (cart.Coupon is { } coupon) return cart.Subtotal * coupon.Percent / 100m;
    if (cart.Customer.Tier == Tier.Gold) return cart.Subtotal * 0.10m;
    if (cart.Subtotal >= 100m) return 5m;
    return 0m;
}
// When rules multiply or start changing weekly, refactor towards strategies, with tests in place.
`,
      { name: 'YAGNI.cs', src: c`
// Built "for the future"
public interface IStorageProviderFactory { IStorageProvider Create(string providerName); }

public sealed class ShopOptions
{
    public string StorageProvider { get; set; } = "Local";    // only "Local" has ever been used
    public bool EnableExperimentalPricing { get; set; }       // never turned on
    public string DefaultCurrency { get; set; } = "EUR";      // the shop only sells in euros
    public int MaxTenants { get; set; } = 1;                  // there is one customer
}
// Each costs code, tests, documentation and attention now, and most never pay off.
// Build them when a real requirement arrives: by then you also know what they must do.
` },
      c`
// Known requirement (signed contract): the shop launches in the UK in March, selling in GBP.
// Designing Money with a currency now is not YAGNI: the need is real and dated.
public readonly record struct Money(decimal Amount, string Currency)
{
    public static Money operator +(Money a, Money b) =>
        a.Currency == b.Currency
            ? new Money(a.Amount + b.Amount, a.Currency)
            : throw new InvalidOperationException($"Cannot add {a.Currency} to {b.Currency}");
}

// A plugin system for "maybe Japan some day" would be speculative.
// Ask what is known and scheduled, not what is merely possible.
`
    ]
  },

  'composition-over-inheritance': {
    details: [
      "Composition over inheritance is the advice, popularised by the Design Patterns book, to build behaviour by combining objects rather than by extending classes. Inheritance is powerful but rigid: it creates a strong, compile-time coupling between a subclass and its base, while composition assembles behaviour from parts that can be replaced, combined and tested independently.",
      "### Is-a versus has-a",
      "Inheritance says 'an `SmsOrderNotifier` is an `OrderNotifier`', fixed when the class is written. Composition says 'an `OrderNotifier` has a notification channel', which can be chosen per customer at run time, replaced in tests, or combined with others. When the variation is in behaviour rather than identity, composition models it more naturally.",
      "### The fragile base class problem",
      "Subclasses depend on their base class's implementation details: which virtual methods it calls, in what order, and what state it sets up. A seemingly safe change to the base, such as caching a result, reordering calls or adding a new virtual method, can break subclasses several levels down that nobody touched. Deep hierarchies amplify this, and combining features leads to class explosion (`CachedLoggingSqlProductCatalog`).",
      "### Composition in practice, and when inheritance fits",
      "The strategy pattern (inject the varying behaviour), the decorator pattern (wrap an object to add behaviour) and dependency injection in general are composition. Inheritance remains the right tool for true specialisation with a stable, deliberately designed base, and for framework extension points built for it: `BackgroundService`, `DbContext`, `ControllerBase`, `JsonConverter<T>`, `DelegatingHandler`. Seal classes that are not designed for inheritance."
    ],
    examples: [
      { src: c`
// Inheritance: the channel is fixed when the class is written
public class OrderNotifier
{
    public virtual Task SendAsync(Order order) { /* email */ }
}
public class SmsOrderNotifier : OrderNotifier
{
    public override Task SendAsync(Order order) { /* SMS */ }
}

// Composition: the channel is a part, chosen per customer at run time
public sealed class ShippingNotifier(IReadOnlyDictionary<ContactChannel, INotificationChannel> channels)
{
    public Task SendAsync(Order order, Customer customer, CancellationToken ct) =>
        channels[customer.PreferredChannel].SendAsync(customer, $"Order {order.Reference} has shipped", ct);
}
` },
      c`
public abstract class ReportBase
{
    public string Render()
    {
        var rows = LoadRows();
        return Header() + string.Join('\n', rows.Select(FormatRow)) + Footer();
    }

    protected abstract IEnumerable<object> LoadRows();
    protected virtual string Header() => "Contoso Coffee\n";
    protected virtual string FormatRow(object row) => row.ToString()!;
    protected virtual string Footer() => "";
}

public class SalesReport : ReportBase { /* ... */ }
public class MonthlySalesReport : SalesReport { protected override string Header() => base.Header() + "Monthly\n"; }
public class MonthlySalesReportWithVat : MonthlySalesReport { /* relies on Header() running before FormatRow() */ }

// Someone changes ReportBase.Render to build the footer first (to show totals at the top),
// and MonthlySalesReportWithVat breaks, three levels down, though nobody touched it.
`,
      { name: 'Composition.cs', src: c`
// Behaviour assembled from parts instead of subclasses
public interface IProductCatalog { Task<Product?> GetAsync(string sku, CancellationToken ct); }

builder.Services.AddScoped<IProductCatalog, SqlProductCatalog>();      // the core
builder.Services.Decorate<IProductCatalog, CachedProductCatalog>();    // decorator: caching (Scrutor)
builder.Services.Decorate<IProductCatalog, MeteredProductCatalog>();   // decorator: metrics
builder.Services.AddScoped<IPricingStrategy, TieredPricing>();         // strategy: swappable rule

// With inheritance: CachedSqlProductCatalog, MeteredCachedSqlProductCatalog, ...
// one class for every combination, each coupled to the internals of the one below.
` },
      c`
// Framework extension point: designed for inheritance, override one method
public sealed class OutboxPublisher(IServiceScopeFactory scopes) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(5));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            await using var scope = scopes.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<OutboxDispatcher>().DispatchPendingAsync(stoppingToken);
        }
    }
}

// True specialisation with a small, stable base: every domain event has an id and a timestamp
public abstract record DomainEvent(Guid Id, DateTimeOffset OccurredAt);
public sealed record OrderShipped(Guid Id, DateTimeOffset OccurredAt, int OrderId, string TrackingNumber)
    : DomainEvent(Id, OccurredAt);
`
    ]
  },

  'law-of-demeter': {
    details: [
      "The Law of Demeter, or principle of least knowledge, says a method should only talk to its immediate collaborators: its own fields, its parameters, objects it creates, and objects returned by those. It should not reach through them into their internals, as in `order.Customer.Address.Country.ShippingZone.Rates`. Each extra hop couples the caller to another class's structure.",
      "### Why chains hurt",
      "Navigation chains make the caller depend on the shape of an entire object graph. Restructuring any class along the path (moving addresses into a collection, or renaming a property) breaks callers that had nothing to do with that concern, and unit tests must construct the whole graph just to exercise one method. The fix is to ask the nearest object for what you actually need, or pass in exactly the data required.",
      "### Tell, don't ask",
      "A closely related guideline: instead of asking an object for its data, deciding something, and then changing its data, tell the object what you want and let it decide. A gift card that exposes `Redeem(amount)` can enforce 'not expired, not frozen, enough balance' in one place; code that reads `Balance` and writes it back duplicates the rule in every caller and can bypass it. This keeps behaviour next to the data it depends on and protects invariants.",
      "### Anaemic models and false positives",
      "An **anaemic domain model**, where entities are just getters and setters and all logic lives in services, usually violates both guidelines, because services must reach into entities and manipulate their state. Moving behaviour into the entities fixes it. Not every chain of dots is a violation: fluent APIs and LINQ return the same kind of object at each step (a query, a builder), so the caller is not navigating strangers' internals."
    ],
    examples: [
      { src: c`
// The checkout page knows the whole object graph
decimal shipping = order.Customer.Address.Country.ShippingZone.Rates
    .First(r => r.Carrier == "Standard").Price;
// A change anywhere along Customer -> Address -> Country -> ShippingZone -> Rates breaks this line,
// and every test has to build that whole graph.

// Ask the nearest collaborator for what you need
decimal shippingCost = shippingRates.StandardRateFor(order.ShippingAddress);
` },
      { src: c`
// Ask: read the state, decide outside, write it back. Every caller re-implements the rules.
if (giftCard.Balance >= amount && !giftCard.IsFrozen && giftCard.ExpiresAt > now)
{
    giftCard.Balance -= amount;
    giftCard.Redemptions.Add(new Redemption(orderId, amount, now));
}

// Tell: the object that owns the data enforces the rules, so they cannot be bypassed
var result = giftCard.Redeem(orderId, amount, now);

public RedeemResult Redeem(int orderId, decimal amount, DateTimeOffset now)
{
    if (IsFrozen) return RedeemResult.Frozen;
    if (ExpiresAt <= now) return RedeemResult.Expired;
    if (amount > Balance) return RedeemResult.InsufficientBalance;

    Balance -= amount;
    _redemptions.Add(new Redemption(orderId, amount, now));
    return RedeemResult.Redeemed;
}
` },
      c`
// Anaemic: Order is a bag of properties, and the rules live in a service that reaches into it
public class Order
{
    public OrderStatus Status { get; set; }
    public DateTimeOffset? ShippedAt { get; set; }
    public string? TrackingNumber { get; set; }
}

public class OrderService
{
    public void Ship(Order order, string trackingNumber, DateTimeOffset now)
    {
        if (order.Status != OrderStatus.Paid) throw new InvalidOperationException("Only paid orders can ship");
        order.Status = OrderStatus.Shipped;
        order.ShippedAt = now;
        order.TrackingNumber = trackingNumber;
    }
}
// Nothing stops another service from setting order.Status = OrderStatus.Shipped directly.

// Rich model: the order protects its own rules, and its setters are private
public void Ship(string trackingNumber, DateTimeOffset now)
{
    if (Status != OrderStatus.Paid) throw new DomainException("Only paid orders can ship");
    Status = OrderStatus.Shipped;
    ShippedAt = now;
    TrackingNumber = trackingNumber;
}
`,
      c`
// Not a violation: every step returns the same kind of object (a query), not a stranger's internals
var topSellers = await db.Orders
    .Where(o => o.PlacedAt >= since)
    .SelectMany(o => o.Lines)
    .GroupBy(l => l.Sku)
    .Select(g => new { Sku = g.Key, Units = g.Sum(l => l.Quantity) })
    .OrderByDescending(x => x.Units)
    .Take(10)
    .ToListAsync(ct);

builder.Services.AddHttpClient<CarrierClient>().AddStandardResilienceHandler();   // builder -> builder

// A violation digs through several different objects' internals:
string city = order.Customer.Addresses[0].City.Name;
`
    ]
  },

  'cohesion-coupling': {
    details: [
      "Cohesion and coupling are the two oldest and most useful measures of modular design, introduced in the structured design work of the 1970s. **Cohesion** is how strongly the parts of a module belong together; **coupling** is how much a module depends on, and must know about, other modules. Good designs aim for high cohesion and low coupling, which together make change local: a new requirement touches one module, and that module's changes do not ripple outward.",
      "### Organise by feature",
      "Folders named `Controllers`, `Services`, `Repositories` and `Dtos` group code by technical role, so one feature is scattered across many folders and every folder mixes unrelated features: low cohesion. Grouping by feature or business capability (`Features/Checkout`, `Features/Returns`) puts everything that changes together side by side. This is the idea behind vertical slice architecture and modular monoliths.",
      "### Managing coupling",
      "Depend on small, stable contracts rather than on other modules' internals: a shipping module that needs weight, destination and bulkiness should receive exactly that, not the whole `Order` entity with its EF Core relationships. Robert C. Martin's metrics help reason about stability: **afferent coupling** (Ca, how many modules depend on this one) and **efferent coupling** (Ce, how many this one depends on) give an instability ratio Ce / (Ca + Ce). Modules that many others depend on should be stable and abstract; volatile details belong in modules nothing depends on.",
      "### Temporal coupling and practical tools",
      "**Temporal coupling** means operations must happen in a particular order (call `SetPeriod`, then `Connect`, then `Run`), which callers inevitably get wrong. Design APIs so invalid sequences cannot be expressed: require everything in the constructor or method call, or use types that only expose the next valid step. The everyday tools for good modularity are separation of concerns, information hiding (`internal` by default, small public surfaces) and explicit module boundaries."
    ],
    examples: [
      { lang: 'text', src: c`
By technical role (low cohesion)          By feature (high cohesion)
  Controllers/OrdersController.cs           Features/Checkout/
  Controllers/CartController.cs               CheckoutEndpoint.cs
  Services/CheckoutService.cs                 CheckoutService.cs
  Services/CartService.cs                     CheckoutRequest.cs
  Validators/CheckoutValidator.cs             CheckoutValidator.cs
  Dtos/CheckoutRequest.cs                   Features/Cart/
  Repositories/OrderRepository.cs             ...

A change to checkout touches five folders.  A change to checkout stays in one folder.
` },
      c`
// Tight: shipping knows Order's internals, its lines, products and their EF relationships
public decimal ShippingCost(Order order) =>
    order.Lines.Where(l => !l.Product.IsDigital).Sum(l => l.Product.WeightKg * l.Quantity) > 20m
        ? 12.95m : 4.95m;

// Loose: a small, stable contract with only what shipping needs
public sealed record ShipmentRequest(string Country, decimal WeightKg, bool HasBulkyItems);

public decimal ShippingCost(ShipmentRequest shipment) =>
    shipment.WeightKg > 20m || shipment.HasBulkyItems ? 12.95m : 4.95m;
`,
      { lang: 'text', src: c`
Module               Ca (used by)   Ce (uses)   Instability = Ce / (Ca + Ce)
Shop.Domain               9             0          0.00   stable: many depend on it, it depends on nothing
Shop.Application          4             2          0.33
Shop.Infrastructure       1             7          0.88   unstable: easy to change, little depends on it
Shop.Api                  0             6          1.00

Healthy: stable modules are abstract and change rarely; volatile code sits in unstable modules.
Warning sign: a module with high Ca AND high Ce, which everything depends on and which changes often.
` },
      c`
// Temporal coupling: works only if callers remember the right order
var export = new InvoiceExport();
export.SetPeriod(from, to);          // forget this and RunAsync exports every invoice since 2015
export.Connect(connectionString);
await export.RunAsync(ct);           // must come last

// Invalid sequences impossible: everything is required up front
public sealed class InvoiceExport(ShopDb db)
{
    public Task<ExportResult> RunAsync(DateOnly from, DateOnly to, CancellationToken ct) { /* ... */ }
}
`,
      c`
// Module boundary: other modules see only this small public surface
namespace Shop.Inventory;

public interface IInventoryModule
{
    Task<bool> TryReserveAsync(string sku, int quantity, Guid orderId, CancellationToken ct);
    Task ReleaseAsync(Guid orderId, CancellationToken ct);
}

// Everything else is internal: tables, EF configuration, warehouse sync, reorder rules
internal sealed class InventoryModule(InventoryDb db) : IInventoryModule { /* ... */ }
internal sealed class InventoryDb(DbContextOptions<InventoryDb> options) : DbContext(options) { /* ... */ }
internal sealed class ReorderPolicy { /* ... */ }

// Checkout can reserve stock, but cannot query inventory tables or bypass the reservation rules.
`
    ]
  },

  'clean-code': {
    details: [
      "Clean code is code that other people (including you in six months) can read, understand and change safely. The ideas were popularised by Robert C. Martin's book of the same name, but most are older and widely shared: meaningful names, small focused functions, clear control flow, honest comments, and types that express the domain. They matter because code is read far more often than it is written.",
      "### Names and functions",
      "Names should reveal intent: `daysUntilExpiry` instead of `d`, `IsEligibleForRefund()` instead of `Check()`, and domain terms the business uses. A function should do one thing at one level of abstraction: a checkout method that reads like the business process (validate, price, charge, save, notify) and delegates details to well-named helpers is easier to understand and change than one that mixes HTTP calls, SQL and pricing arithmetic.",
      "### Control flow and parameters",
      "Guard clauses that handle invalid cases first and return early keep the main path flat and visible, instead of buried under nested `if` statements. Boolean flag parameters (`Send(order, true, false)`) hide meaning at the call site and usually indicate a function doing two things; separate methods or an enum make intent explicit.",
      "### Comments and types",
      "Comments should explain *why*: a business reason, a workaround for an external system, a non-obvious trade-off. When a comment explains *what* the code does, the code can usually say it itself through a better name or an extracted method. Finally, use the type system to make illegal states unrepresentable: value objects for emails and money, enums or closed hierarchies for states, `required` members for mandatory data. Every invalid state the compiler rejects is a bug that cannot happen at run time."
    ],
    examples: [
      { src: c`
// Before: what is 3? what is d? what does Check check?
public bool Check(Order o, int d) => o.Status == 3 && (DateTime.Now - o.Dt).Days < d;

// After: the code says what it means
private static readonly TimeSpan RefundWindow = TimeSpan.FromDays(14);

public bool IsEligibleForRefund(Order order, DateTimeOffset now) =>
    order.Status == OrderStatus.Delivered && now - order.DeliveredAt < RefundWindow;
` },
      c`
// Reads like the business process; the details live one level down
public async Task<Order> CheckoutAsync(Cart cart, PaymentDetails payment, CancellationToken ct)
{
    EnsureCartCanBeCheckedOut(cart);
    var order = CreateOrder(cart);
    await ChargeAsync(order, payment, ct);
    await SaveAndNotifyAsync(order, ct);
    return order;
}

private void EnsureCartCanBeCheckedOut(Cart cart) { /* empty cart, stock, address checks */ }
private Order CreateOrder(Cart cart) { /* prices, discounts, VAT */ }
private Task ChargeAsync(Order order, PaymentDetails payment, CancellationToken ct) { /* gateway call */ }
private Task SaveAndNotifyAsync(Order order, CancellationToken ct) { /* repository, notifier */ }
`,
      c`
// Before: the real work is buried four levels deep
public IResult Refund(Order? order, decimal amount)
{
    if (order != null)
    {
        if (order.Status == OrderStatus.Delivered)
        {
            if (amount <= order.Total)
            {
                order.Refund(amount);
                return Results.Ok();
            }
            else return Results.BadRequest("The amount exceeds the order total");
        }
        else return Results.Conflict("The order has not been delivered");
    }
    else return Results.NotFound();
}

// After: guard clauses first, then the happy path reads straight down
public IResult Refund(Order? order, decimal amount)
{
    if (order is null) return Results.NotFound();
    if (order.Status != OrderStatus.Delivered) return Results.Conflict("The order has not been delivered");
    if (amount > order.Total) return Results.BadRequest("The amount exceeds the order total");

    order.Refund(amount);
    return Results.Ok();
}
`,
      c`
// What do true and false mean here?
await mailer.SendOrderEmailAsync(order, true, false, ct);

// Separate methods, or an enum, say it at the call site
await mailer.SendOrderConfirmationAsync(order, ct);
await mailer.SendShippingUpdateAsync(order, ShippingUpdate.Delayed, ct);

public enum ShippingUpdate { Dispatched, Delayed, OutForDelivery, Delivered }
`,
      c`
// Noise: repeats what the code already says
// increment the retry count by one
retryCount++;

// Useful: explains WHY, which the code cannot say
// The carrier API answers 409 for a duplicate label even when our first request timed out on
// their side, so treat 409 as success and fetch the existing label instead of retrying.
if (response.StatusCode == HttpStatusCode.Conflict)
    return await carrier.GetLabelAsync(shipmentId, ct);

// A comment explaining WHAT is a hint to rename or extract:
//   // check if customer is gold and order is large
//   if (customer.Tier == Tier.Gold && order.Total > 200)
// becomes
//   if (QualifiesForPriorityShipping(customer, order))
`,
      { src: c`
// Primitive soup: every field can hold nonsense, and nothing stops it
public class LooseOrder
{
    public string Email { get; set; } = "";       // "not-an-email"
    public decimal Total { get; set; }            // -10
    public string Currency { get; set; } = "";    // "Euro", "eur", ""
    public bool IsPaid { get; set; }
    public DateTimeOffset? PaidAt { get; set; }   // IsPaid is false but PaidAt is set?
}

// Types that can only hold valid values
public sealed record EmailAddress
{
    public string Value { get; }
    public EmailAddress(string value) =>
        Value = MailAddress.TryCreate(value, out _) ? value : throw new ArgumentException($"Invalid email address: {value}");
}

public enum Currency { EUR, GBP, USD }
public readonly record struct Money(decimal Amount, Currency Currency);

public abstract record PaymentState
{
    public sealed record Unpaid : PaymentState;
    public sealed record Paid(DateTimeOffset At, string PaymentId) : PaymentState;   // no "paid without a date"
}

public sealed class Order
{
    public required EmailAddress CustomerEmail { get; init; }
    public required Money Total { get; init; }
    public PaymentState Payment { get; private set; } = new PaymentState.Unpaid();
}
` }
    ]
  },

  'code-smells': {
    details: [
      "A code smell, a term coined by Kent Beck and popularised by Martin Fowler's Refactoring, is a surface symptom that often indicates a deeper design problem. A smell is not a bug and not always a problem; it is a prompt to look closer. A 60-line method might be perfectly clear, while a 15-line method with four levels of nesting is not.",
      "### Common smells",
      "**Long methods** and **large classes** do too much and are hard to understand and test. **Long parameter lists** often hide a missing concept that should be a parameter object or value object. **Primitive obsession** uses strings and decimals for emails, money, SKUs and identifiers, so validation is scattered and values are easy to mix up. **Feature envy** is a method more interested in another class's data than its own. **Shotgun surgery** means one change requires small edits across many classes, while **divergent change** means one class changes for many unrelated reasons. **Duplicated code**, **switch statements on type** repeated across the codebase, **data clumps** that always travel together, **speculative generality** and **dead code** complete the usual list.",
      "### Refactoring safely",
      "Each smell has well-known refactorings: Extract Method, Extract Class, Introduce Parameter Object, Replace Primitive with Value Object, Move Method, Replace Conditional with Polymorphism, Inline, and Remove Dead Code. Refactoring means changing structure without changing behaviour, so do it in small steps with tests running after each one, and keep refactoring commits separate from behaviour changes so reviews stay easy. IDE automated refactorings (rename, extract, move, change signature) are safer than manual edits because they use the compiler's understanding of the code.",
      "### When to refactor",
      "The most sustainable approach is continuous: improve code you are already touching for a feature or bug fix (the 'boy scout rule'), and refactor first to make the coming change easy. Large standalone refactoring projects are riskier and harder to justify. Use analyzers (Sonar, Roslynator, the .NET code-quality rules) and code review to spot smells early, and prioritise those in code that changes often, since that is where they cost the most."
    ]
  }
});
