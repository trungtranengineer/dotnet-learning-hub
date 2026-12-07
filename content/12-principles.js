DN.track({
  id: 'principles',
  title: 'Design Principles',
  ns: 'Design.Principles',
  stage: 'Design',
  patterns: true,
  blurb: 'SOLID, DRY, KISS, YAGNI, composition over inheritance, the Law of Demeter, cohesion and coupling, clean code and code smells. Patterns are applications of these ideas.',
  topics: [
    {
      id: 'srp',
      title: 'Single Responsibility Principle',
      level: 1,
      tags: ['solid', 'srp', 'cohesion'],
      summary: 'A module should have one reason to change: it should answer to one actor or business concern. Mixing pricing rules, persistence and email in one class means unrelated changes collide.',
      points: [
        '"One reason to change" is about people and concerns, not about classes having one method.',
        'Signs of a violation: a class name with "And" or "Manager", many unrelated dependencies, or edits for unrelated features touching the same file.',
        'Split by concern: calculation, persistence, notification, formatting.',
        'Do not over-split; a class with three tiny collaborators that always change together is not an improvement.'
      ],
      code: [{ name: 'Before.cs', src: c`
public class InvoiceService
{
    public void Process(Order order)
    {
        // pricing rules (finance changes these)
        var total = order.Lines.Sum(l => l.Qty * l.Price) * 1.1m;

        // persistence (DBA / infrastructure changes these)
        using var conn = new SqlConnection("...");
        conn.Execute("INSERT INTO Invoices ...", new { order.Id, total });

        // notification (marketing changes these)
        new SmtpClient("smtp.example.com").Send("shop@example.com", order.Email, "Invoice", $"Total {total}");
    }
}
` }, { name: 'After.cs', src: c`
public sealed class InvoiceCalculator
{
    public decimal Total(Order order) => order.Lines.Sum(l => l.Qty * l.Price) * 1.1m;
}

public interface IInvoiceRepository { Task SaveAsync(Invoice invoice, CancellationToken ct); }
public interface IInvoiceNotifier { Task SendAsync(Invoice invoice, CancellationToken ct); }

public sealed class InvoiceService(InvoiceCalculator calc, IInvoiceRepository repo, IInvoiceNotifier notifier)
{
    public async Task ProcessAsync(Order order, CancellationToken ct)
    {
        var invoice = new Invoice(order.Id, calc.Total(order), order.Email);
        await repo.SaveAsync(invoice, ct);
        await notifier.SendAsync(invoice, ct);
    }
}
` }],
      qa: [['What does "one reason to change" mean in SRP?', 'A module should be responsible to one actor or concern, so a change requested by one group (for example finance) does not force edits to code owned by another (for example marketing).']],
      related: ['cohesion-coupling', 'ocp', 'facade']
    },
    {
      id: 'ocp',
      title: 'Open/Closed Principle',
      level: 2,
      tags: ['solid', 'ocp', 'extensibility'],
      summary: 'Software should be open for extension but closed for modification: add new behaviour by adding code (a new class), not by editing a growing `switch` in stable code.',
      points: [
        'Typical tools: polymorphism, strategies, plugins, events, decorators.',
        'Apply it where variation actually happens; predicting every extension point leads to over-engineering.',
        'A `switch` on type that appears in several places is a strong hint to introduce polymorphism.',
        'In C#, a closed `switch` expression over a sealed hierarchy can be fine when the set of cases is truly fixed.'
      ],
      code: [{ name: 'Before.cs', src: c`
public decimal Shipping(Order order, string method) => method switch
{
    "standard" => 5m,
    "express"  => order.Weight * 2.5m,
    "pickup"   => 0m,
    _ => throw new NotSupportedException(method)   // every new carrier edits this method
};
` }, { name: 'After.cs', src: c`
public interface IShippingRate
{
    string Method { get; }
    decimal For(Order order);
}

public sealed class StandardRate : IShippingRate { public string Method => "standard"; public decimal For(Order o) => 5m; }
public sealed class ExpressRate  : IShippingRate { public string Method => "express";  public decimal For(Order o) => o.Weight * 2.5m; }
public sealed class DroneRate    : IShippingRate { public string Method => "drone";    public decimal For(Order o) => 12m; } // new: no edits elsewhere

public sealed class ShippingCalculator(IEnumerable<IShippingRate> rates)
{
    private readonly Dictionary<string, IShippingRate> _rates = rates.ToDictionary(r => r.Method);

    public decimal Calculate(Order order, string method) =>
        _rates.TryGetValue(method, out var rate) ? rate.For(order) : throw new NotSupportedException(method);
}

// Registration: adding a carrier = adding one line
builder.Services.AddSingleton<IShippingRate, DroneRate>();
` }],
      qa: [['How do you usually achieve the Open/Closed Principle in C#?', 'By depending on an abstraction (interface or base class) and adding new implementations, for example strategies registered in DI, instead of editing a conditional in existing code.']],
      related: ['strategy', 'decorator', 'srp']
    },
    {
      id: 'lsp',
      title: 'Liskov Substitution Principle',
      level: 2,
      tags: ['solid', 'lsp', 'inheritance', 'contracts'],
      summary: 'Subtypes must be usable anywhere their base type is expected without surprising the caller. A subclass that throws `NotSupportedException` or weakens guarantees breaks the contract.',
      points: [
        'Subtypes may not strengthen preconditions (demand more) or weaken postconditions (promise less).',
        'The classic counterexample: `Square : Rectangle` where setting width also changes height.',
        '`ReadOnlyCollection<T>` implementing `IList<T>` and throwing on `Add` is a famous BCL compromise, which is why `IReadOnlyList<T>` exists.',
        'If a subtype cannot honour the contract, it should not inherit; model the capability with a separate interface.'
      ],
      code: [{ name: 'Violation.cs', src: c`
public class FileStore
{
    public virtual void Save(string path, byte[] data) => File.WriteAllBytes(path, data);
}

public class ReadOnlyFileStore : FileStore
{
    public override void Save(string path, byte[] data) =>
        throw new NotSupportedException();   // callers of FileStore did not expect this
}

void Backup(FileStore store) => store.Save("backup.bin", data);   // crashes for ReadOnlyFileStore
` }, { name: 'Fixed.cs', src: c`
public interface IReadableStore { byte[] Read(string path); }
public interface IWritableStore : IReadableStore { void Save(string path, byte[] data); }

public sealed class DiskStore : IWritableStore
{
    public byte[] Read(string path) => File.ReadAllBytes(path);
    public void Save(string path, byte[] data) => File.WriteAllBytes(path, data);
}

public sealed class ArchiveStore : IReadableStore
{
    public byte[] Read(string path) => ArchiveClient.Download(path);
}

void Backup(IWritableStore store) => store.Save("backup.bin", data);   // only writable stores accepted
` }],
      qa: [['Why is a subclass that throws NotSupportedException for an inherited method an LSP violation?', 'Code written against the base type expects the method to work; substituting the subclass changes behaviour and breaks that code, so the subtype is not truly substitutable.']],
      related: ['inheritance', 'isp', 'composition-over-inheritance']
    },
    {
      id: 'isp',
      title: 'Interface Segregation Principle',
      level: 2,
      tags: ['solid', 'isp', 'interfaces'],
      summary: 'Clients should not depend on methods they do not use. Prefer several small, role-based interfaces over one fat interface.',
      points: [
        'Fat interfaces force implementers to stub methods and couple consumers to irrelevant changes.',
        'Define interfaces from the consumer\'s point of view: what does this caller need?',
        'One class can implement several small interfaces.',
        'CQRS-style splits (`IOrderReader`, `IOrderWriter`) are a common application.'
      ],
      code: [{ name: 'Before.cs', src: c`
public interface IUserService
{
    User? Find(int id);
    void Register(User user);
    void ResetPassword(int id);
    byte[] ExportAllToCsv();
    void SendNewsletter(string html);
}
// The profile page needs Find only, but depends on (and must mock) everything.
` }, { name: 'After.cs', src: c`
public interface IUserLookup { User? Find(int id); }
public interface IUserRegistration { void Register(User user); void ResetPassword(int id); }
public interface IUserExport { byte[] ExportAllToCsv(); }

public sealed class UserService : IUserLookup, IUserRegistration, IUserExport
{
    public User? Find(int id) => null;
    public void Register(User user) { }
    public void ResetPassword(int id) { }
    public byte[] ExportAllToCsv() => [];
}

public sealed class ProfilePage(IUserLookup users)   // depends only on what it uses
{
    public string Title(int id) => users.Find(id)?.Name ?? "Unknown";
}
` }],
      qa: [['What is a sign that an interface violates ISP?', 'Implementers leave methods throwing NotImplementedException, or most consumers use only a small subset of its members.']],
      related: ['interfaces', 'lsp', 'dip']
    },
    {
      id: 'dip',
      title: 'Dependency Inversion Principle',
      level: 2,
      tags: ['solid', 'dip', 'abstractions', 'di'],
      summary: 'High-level policy should not depend on low-level details; both should depend on abstractions, and the abstraction belongs to the high-level side. Dependency injection is the usual mechanism.',
      points: [
        'Business logic depends on `IPaymentGateway`; the Stripe adapter implements it. The domain never references the Stripe SDK.',
        'The interface is owned by the consumer (application layer), not the infrastructure project. That is the "inversion".',
        'DIP is a design principle; DI is a technique; the container is a tool.',
        'Do not create interfaces for everything: pure functions and value objects need no abstraction.'
      ],
      code: [{ name: 'Before.cs', src: c`
public class CheckoutService
{
    private readonly StripeClient _stripe = new("sk_live_...");   // high level depends on a detail
    public void Pay(Order o) => _stripe.Charge(o.Total, o.CardToken);
}
` }, { name: 'After.cs', src: c`
// Application layer owns the abstraction
public interface IPaymentGateway
{
    Task<PaymentResult> ChargeAsync(Money amount, string token, CancellationToken ct);
}

public sealed class CheckoutService(IPaymentGateway payments)
{
    public Task<PaymentResult> PayAsync(Order o, CancellationToken ct) =>
        payments.ChargeAsync(o.Total, o.CardToken, ct);
}

// Infrastructure layer implements it
public sealed class StripePaymentGateway(StripeClient stripe) : IPaymentGateway
{
    public async Task<PaymentResult> ChargeAsync(Money amount, string token, CancellationToken ct)
    {
        var charge = await stripe.ChargeAsync(amount.Amount, amount.Currency, token, ct);
        return charge.Succeeded ? PaymentResult.Success(charge.Id) : PaymentResult.Failed(charge.Error);
    }
}

builder.Services.AddScoped<IPaymentGateway, StripePaymentGateway>();
` }],
      qa: [['What is inverted in the Dependency Inversion Principle?', 'The direction of source-code dependency: instead of policy depending on details, details depend on an abstraction owned by the policy layer.']],
      related: ['dependency-injection', 'di-pattern', 'clean-architecture', 'hexagonal-architecture']
    },
    {
      id: 'dry-kiss-yagni',
      title: 'DRY, KISS and YAGNI',
      level: 1,
      tags: ['dry', 'kiss', 'yagni', 'simplicity'],
      summary: 'Three guardrails against needless complexity. **DRY**: each piece of knowledge has one authoritative place. **KISS**: prefer the simplest design that works. **YAGNI**: do not build for requirements you do not have yet.',
      points: [
        'DRY is about knowledge, not text. Two similar-looking snippets that change for different reasons are not duplication; merging them couples unrelated rules.',
        'The rule of three: tolerate duplication twice, extract on the third occurrence once the pattern is clear.',
        'KISS: plain methods before frameworks, a list before a custom collection, a function before an inheritance hierarchy.',
        'YAGNI: speculative abstractions, plugin systems and configuration knobs cost now and often never pay off.',
        'These are heuristics; balance them against clear, known requirements.'
      ],
      code: [{ name: 'Wrong DRY.cs', src: c`
// Looks duplicated, but these rules change for different reasons
static bool IsValidUsername(string s) => s.Length is >= 3 and <= 20;
static bool IsValidCouponCode(string s) => s.Length is >= 3 and <= 20;

// "DRYing" them into one method couples the account team and the marketing team
static bool IsValidShortText(string s) => s.Length is >= 3 and <= 20;
` }, { name: 'YAGNI.cs', src: c`
// Speculative: an abstract factory of providers for a single CSV export
public interface IExportProviderFactory { IExportProvider Create(ExportFormat format); }

// Enough for today's requirement
public static class OrderCsvExport
{
    public static string ToCsv(IEnumerable<Order> orders) =>
        "Id,Total\n" + string.Join("\n", orders.Select(o => $"{o.Id},{o.Total}"));
}
` }],
      qa: [['When is merging two similar code blocks a DRY mistake?', 'When they represent different knowledge that changes for different reasons; merging couples them so a change to one rule breaks the other.']],
      related: ['clean-code', 'srp', 'code-smells']
    },
    {
      id: 'composition-over-inheritance',
      title: 'Composition over inheritance',
      level: 2,
      tags: ['composition', 'inheritance', 'design'],
      summary: 'Build behaviour by combining small objects rather than through deep class hierarchies. Composition is more flexible, easier to test, and avoids the fragile base class problem.',
      points: [
        'Inheritance is an "is-a" relationship fixed at compile time; composition is a "has-a" relationship that can change at run time.',
        'Deep hierarchies make subclasses depend on base-class internals; a base change can break every subclass.',
        'Strategy, decorator and dependency injection are composition in practice.',
        'Inheritance still fits true specialisations with a stable base, or framework extension points like `BackgroundService`.'
      ],
      code: [{ name: 'Inheritance.cs', src: c`
public class Notifier { public virtual void Send(string msg) { } }
public class EmailNotifier : Notifier { }
public class SmsNotifier : Notifier { }
public class EmailAndSmsNotifier : EmailNotifier { }        // combinations explode
public class LoggedEmailAndSmsNotifier : EmailAndSmsNotifier { }
` }, { name: 'Composition.cs', src: c`
public interface IChannel { Task SendAsync(string to, string msg, CancellationToken ct); }

public sealed class Notifier(IEnumerable<IChannel> channels, ILogger<Notifier> log)
{
    public async Task NotifyAsync(string to, string msg, CancellationToken ct)
    {
        foreach (var channel in channels)
        {
            await channel.SendAsync(to, msg, ct);
            log.LogInformation("Sent via {Channel}", channel.GetType().Name);
        }
    }
}

builder.Services.AddSingleton<IChannel, EmailChannel>();
builder.Services.AddSingleton<IChannel, SmsChannel>();      // combine freely
` }],
      qa: [['What is the fragile base class problem?', 'Changes inside a base class unexpectedly break subclasses that depend on its internal behaviour, because inheritance couples them tightly.']],
      related: ['inheritance', 'strategy', 'decorator', 'lsp']
    },
    {
      id: 'law-of-demeter',
      title: 'Law of Demeter and Tell, Don\'t Ask',
      level: 2,
      tags: ['demeter', 'encapsulation', 'tell dont ask'],
      summary: 'Talk to your immediate friends, not to strangers: avoid chains like `order.Customer.Address.Country.TaxRate`. And tell objects what to do instead of asking for their data and deciding for them.',
      points: [
        'Long navigation chains couple the caller to the whole object graph.',
        'Tell, Don\'t Ask keeps behaviour next to the data it needs, which protects invariants.',
        'An anaemic model (only getters and setters, logic in services) usually violates both.',
        'Fluent APIs and LINQ chains are not violations: they return the same kind of object, not strangers.'
      ],
      code: [{ name: 'Ask.cs', src: c`
// The service reaches into the order and makes decisions for it
if (order.Status == OrderStatus.Paid && order.Shipment == null && order.Customer.Address.Country.CanShipTo)
{
    order.Status = OrderStatus.Shipped;
    order.Shipment = new Shipment(DateTime.UtcNow);
}
` }, { name: 'Tell.cs', src: c`
order.Ship(time.GetUtcNow());     // the order enforces its own rules

public class Order
{
    public OrderStatus Status { get; private set; }
    public Shipment? Shipment { get; private set; }
    private Address ShippingAddress { get; set; } = null!;

    public void Ship(DateTimeOffset at)
    {
        if (Status != OrderStatus.Paid) throw new InvalidOperationException("Only paid orders ship.");
        if (!ShippingAddress.CanShipTo) throw new InvalidOperationException("Destination not supported.");
        Status = OrderStatus.Shipped;
        Shipment = new Shipment(at);
    }
}
` }],
      qa: [['What does Tell, Don\'t Ask mean?', 'Instead of querying an object\'s state and making decisions outside it, call a method that tells the object what to do, so the logic and its rules live with the data.']],
      related: ['ddd-entities-value-objects', 'cohesion-coupling']
    },
    {
      id: 'cohesion-coupling',
      title: 'Cohesion and coupling',
      level: 2,
      tags: ['cohesion', 'coupling', 'modularity'],
      summary: 'Good design has **high cohesion** (things that change together live together) and **low coupling** (modules know as little as possible about each other). Most principles and patterns serve these two goals.',
      points: [
        'Cohesion: a module\'s parts work on the same concept. Organising by feature usually beats organising by technical type.',
        'Coupling: how much one module must know about another. Depend on small, stable interfaces.',
        'Afferent coupling (who depends on me) and efferent coupling (whom I depend on) help judge stability.',
        'Temporal coupling (methods that must be called in a certain order) is a design smell; make invalid sequences impossible.',
        'Separation of concerns, information hiding and modular boundaries are the practical tools.'
      ],
      code: [{ name: 'By layer (low cohesion)', lang: 'text', src: c`
Controllers/
  OrdersController.cs
  CustomersController.cs
Services/
  OrderService.cs
  CustomerService.cs
Repositories/
  OrderRepository.cs
  CustomerRepository.cs
Dtos/
  OrderDto.cs
  CustomerDto.cs
` }, { name: 'By feature (high cohesion)', lang: 'text', src: c`
Orders/
  PlaceOrder.cs          endpoint + request + handler + validator
  CancelOrder.cs
  GetOrder.cs
  Order.cs
Customers/
  RegisterCustomer.cs
  GetCustomer.cs
  Customer.cs
` }],
      qa: [['Why does organising code by feature tend to increase cohesion?', 'Code that changes together for a feature lives in one place, so a change touches one folder instead of spreading across controllers, services, repositories and DTO folders.']],
      related: ['srp', 'vertical-slice-architecture', 'modular-monolith']
    },
    {
      id: 'clean-code',
      title: 'Clean code habits',
      level: 1,
      tags: ['naming', 'functions', 'readability'],
      summary: 'Code is read far more often than written. Clear names, small focused methods, guard clauses and explicit intent do more for maintainability than any pattern.',
      points: [
        'Names reveal intent: `daysUntilExpiry`, not `d`; `IsEligibleForRefund()`, not `Check()`.',
        'Methods do one thing at one level of abstraction; extract steps into well-named methods.',
        'Prefer guard clauses and early returns over deep nesting.',
        'Avoid boolean flag parameters that switch behaviour; use two methods or an enum.',
        'Comments explain why, not what; if you need a comment to explain what, rename or extract.',
        'Make illegal states unrepresentable with types (value objects, enums, required members).'
      ],
      code: [{ name: 'Before.cs', src: c`
public decimal Calc(Order o, bool f)
{
    decimal r = 0;
    if (o != null)
    {
        if (o.Lines.Count > 0)
        {
            foreach (var l in o.Lines) r += l.P * l.Q;
            if (f) r = r * 0.9m;   // apply discount
        }
    }
    return r;
}
` }, { name: 'After.cs', src: c`
public decimal Subtotal(Order order)
{
    ArgumentNullException.ThrowIfNull(order);
    return order.Lines.Sum(line => line.UnitPrice * line.Quantity);
}

public decimal TotalWithLoyaltyDiscount(Order order) =>
    Subtotal(order) * (1 - LoyaltyDiscountRate);

private const decimal LoyaltyDiscountRate = 0.10m;
` }],
      qa: [['Why avoid boolean flag parameters?', 'They hide two behaviours behind one method name and make call sites unreadable (Calc(order, true)); separate methods or an enum state the intent.']],
      related: ['code-smells', 'dry-kiss-yagni', 'analyzers-editorconfig']
    },
    {
      id: 'code-smells',
      title: 'Code smells and refactorings',
      level: 2,
      tags: ['refactoring', 'smells', 'maintainability'],
      summary: 'A code smell is a surface sign of a deeper design problem. Each common smell has well-known refactorings, ideally done in small steps under test.',
      table: {
        title: 'Smell to refactoring',
        head: ['Smell', 'Symptom', 'Refactoring'],
        rows: [
          ['Long method', 'Scrolling to understand one method', 'Extract Method, Compose Method'],
          ['Large class', 'Many fields and unrelated methods', 'Extract Class, split by responsibility'],
          ['Long parameter list', '5+ parameters, often passed together', 'Introduce Parameter Object'],
          ['Primitive obsession', 'Strings and decimals for emails, money, IDs', 'Replace with Value Object'],
          ['Feature envy', 'A method mostly uses another class\'s data', 'Move Method'],
          ['Switch on type', 'Same switch repeated in many places', 'Replace Conditional with Polymorphism'],
          ['Shotgun surgery', 'One change edits many files', 'Move related code together'],
          ['Data clumps', 'The same fields always appear together', 'Extract Class'],
          ['Speculative generality', 'Unused abstractions and hooks', 'Inline Class, Collapse Hierarchy'],
          ['Temporal coupling', 'Init() must be called before Use()', 'Constructor injection, builder']
        ]
      },
      code: [{ name: 'Primitive obsession', src: c`
// Before: any string is accepted
public void Register(string email, string phone, decimal credit, string currency) { }

// After: invalid values cannot exist
public readonly record struct Email
{
    public string Value { get; }
    public Email(string value) =>
        Value = MailAddress.TryCreate(value, out _) ? value.ToLowerInvariant()
              : throw new ArgumentException("Invalid email", nameof(value));
}

public void Register(Email email, PhoneNumber phone, Money credit) { }
` }],
      qa: [['What is primitive obsession and how do you fix it?', 'Using primitives (strings, decimals) for domain concepts like emails or money; replace them with small value objects that validate and carry behaviour.']],
      related: ['clean-code', 'ddd-entities-value-objects', 'tdd']
    }
  ]
});
