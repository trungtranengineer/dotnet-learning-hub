DN.deepDive({
  'singleton': {
    details: [
      "The Singleton pattern ensures a class has exactly one instance and provides a global point of access to it. It is one of the original Gang of Four patterns and probably the most debated: the 'exactly one instance' part is often useful, while the 'global access' part tends to create hidden dependencies.",
      "### The classic implementation",
      "A classic singleton has a private constructor, so no other code can create instances, and a static property or field that holds the one instance. In C# the simplest thread-safe version is a `static readonly` field or a static auto-property initializer: the CLR runs type initialisers exactly once, with locking handled by the runtime. When construction is expensive and should happen only if the instance is actually used, `Lazy<T>` adds explicit laziness with the same thread-safety guarantees. Hand-written double-checked locking is unnecessary in modern C#.",
      "### The problem with global access",
      "Code that calls `TaxRates.Instance` directly has a dependency that does not appear in its constructor or parameters. It cannot be replaced in tests, tests that mutate the singleton affect each other, and the singleton's own dependencies (configuration, files, network) are dragged into every test. This is the same problem as any mutable global variable.",
      "### Singletons through dependency injection",
      "Registering a service with `AddSingleton` keeps the useful part, one shared instance for the application's lifetime, while making the dependency explicit in constructors and replaceable in tests and in different environments. Because a singleton is shared by every concurrent request, it must be thread-safe: use immutable data, concurrent collections or explicit synchronisation, and never capture scoped services such as a `DbContext` inside it. Enabling `ValidateScopes` (on by default in Development) catches the latter."
    ],
    examples: [
      { name: 'Classic.cs', src: c`
public sealed class CurrencyRates
{
    public static CurrencyRates Instance { get; } = new();    // the one instance

    private readonly FrozenDictionary<string, decimal> _perEuro;

    private CurrencyRates()                                   // nobody else can call new
    {
        _perEuro = LoadRatesFromEmbeddedFile();
    }

    public decimal ToEuro(decimal amount, string currency) => amount / _perEuro[currency];

    private static FrozenDictionary<string, decimal> LoadRatesFromEmbeddedFile() { /* ... */ }
}

decimal euros = CurrencyRates.Instance.ToEuro(25m, "GBP");
` },
      c`
// static readonly: the CLR runs the initialiser once, thread-safely, before first use
public sealed class CountryCatalog
{
    public static readonly CountryCatalog Instance = new();
    private CountryCatalog() { /* load the ISO 3166 country list */ }
}

// Lazy<T>: built on first access to .Value, exactly once even under contention
public sealed class GeoIpDatabase
{
    private static readonly Lazy<GeoIpDatabase> s_instance = new(() => new GeoIpDatabase("data/geoip-country.db"));
    public static GeoIpDatabase Instance => s_instance.Value;

    private GeoIpDatabase(string path) { /* opens a 60 MB file: only pay for it if it is used */ }
}
// No hand-written double-checked locking needed: both idioms are simpler and correct.
`,
      c`
public sealed class CheckoutService
{
    public decimal Total(Cart cart) =>
        cart.Subtotal * (1 + TaxRates.Instance.For(cart.Country))     // hidden dependency
        + ShippingCalculator.Instance.Cost(cart);                      // and another
}
// Nothing in the constructor reveals these dependencies, tests cannot substitute them,
// and a test that changes TaxRates.Instance changes it for every other test in the run.
`,
      { name: 'Modern (DI).cs', src: c`
builder.Services.AddSingleton<ITaxRates, TaxRates>();     // one instance for the app's lifetime
builder.Services.AddSingleton<IShippingCalculator, ShippingCalculator>();

public sealed class CheckoutService(ITaxRates taxRates, IShippingCalculator shipping)
{
    public decimal Total(Cart cart) =>
        cart.Subtotal * (1 + taxRates.For(cart.Country)) + shipping.Cost(cart);
}

// Still one shared instance, but the dependency is visible, and a test simply passes
// new CheckoutService(new FakeTaxRates(0.21m), new FlatShipping(4.95m)).
` },
      c`
// Bug: unsynchronised mutable state in a singleton shared by every concurrent request
public sealed class UnsafeRecentlyViewed
{
    private readonly Dictionary<string, List<string>> _byCustomer = new();   // not thread-safe
}

// Thread-safe: a concurrent dictionary of immutable lists
public sealed class RecentlyViewed
{
    private readonly ConcurrentDictionary<string, ImmutableList<string>> _byCustomer = new();

    public void Add(string customerId, string sku) =>
        _byCustomer.AddOrUpdate(customerId,
            _ => [sku],
            (_, list) => list.Remove(sku).Insert(0, sku).Take(20).ToImmutableList());

    public IReadOnlyList<string> For(string customerId) =>
        _byCustomer.TryGetValue(customerId, out var list) ? list : [];
}
// And never capture a scoped service (a DbContext) in a singleton: ValidateScopes reports it.
`
    ]
  },

  'factory-method': {
    details: [
      "The Factory Method pattern defines an interface for creating an object but lets subclasses decide which class to instantiate. The creating class, the **Creator**, contains a workflow that uses a product through its interface and delegates only the creation step to a method that subclasses override.",
      "### Structure",
      "The **Product** is an interface (`IShippingLabel`), with **ConcreteProducts** such as a PDF label for office printers and a ZPL label for thermal warehouse printers. The **Creator** declares the factory method (`CreateLabel()`) and implements the shared logic around it: render the label, send it to the printer, record that it was printed. **ConcreteCreators** override the factory method to return a specific product. The client works with the creator and never needs to know which product it got.",
      "### Idiomatic C#",
      "In modern .NET the same idea is usually expressed with composition rather than subclassing. The creation step is passed in as a delegate (`Func<Stream, IReportWriter>`) or as a factory interface resolved from dependency injection. The framework itself is full of factory interfaces: `IHttpClientFactory`, `IDbContextFactory<TContext>`, `ILoggerFactory`, `IServiceScopeFactory`. Keyed services let you choose an implementation by name, such as an export format.",
      "### Static factory methods",
      "A simpler, related idiom is the static factory method or named constructor: `TimeSpan.FromMinutes(5)`, `Guid.CreateVersion7()`, `Money.Euros(18.90m)`, `Result.Ok(value)`. Unlike constructors, they have descriptive names, can validate input, return cached instances or subtypes, and make call sites read like the domain. They are not the GoF pattern, but they solve the everyday version of the same problem: making creation explicit and intention-revealing."
    ],
    examples: [
      { name: 'GoF style.cs', src: c`
// Product and ConcreteProducts
public interface IShippingLabel { byte[] Render(Shipment shipment); }
public sealed class PdfLabel : IShippingLabel { public byte[] Render(Shipment s) { /* A6 PDF */ } }
public sealed class ZplLabel : IShippingLabel { public byte[] Render(Shipment s) { /* thermal printer language */ } }

// Creator: declares the factory method and contains the logic that uses the product
public abstract class LabelPrinter(IPrinterConnection printer)
{
    protected abstract IShippingLabel CreateLabel();          // the factory method

    public async Task PrintAsync(Shipment shipment, CancellationToken ct)
    {
        IShippingLabel label = CreateLabel();
        await printer.SendAsync(label.Render(shipment), ct);
        shipment.MarkLabelPrinted();
    }
}

// ConcreteCreators: decide which product to create
public sealed class OfficeLabelPrinter(IPrinterConnection p) : LabelPrinter(p)
{
    protected override IShippingLabel CreateLabel() => new PdfLabel();
}
public sealed class WarehouseLabelPrinter(IPrinterConnection p) : LabelPrinter(p)
{
    protected override IShippingLabel CreateLabel() => new ZplLabel();
}
` },
      c`
public abstract class ReportExporter(IReportStore store, IAuditLog audit)
{
    // The shared workflow: load, write header and rows, upload, audit.
    public async Task<Uri> ExportAsync(ReportQuery query, CancellationToken ct)
    {
        var rows = await query.LoadAsync(ct);
        await using var stream = new MemoryStream();

        IReportWriter writer = CreateWriter(stream);      // the only step subclasses change
        writer.WriteHeader(query.Columns);
        foreach (var row in rows) writer.WriteRow(row);
        await writer.FlushAsync(ct);

        Uri uri = await store.UploadAsync(stream, $"{query.Name}.{writer.Extension}", ct);
        await audit.RecordExportAsync(query.Name, uri, ct);
        return uri;
    }

    protected abstract IReportWriter CreateWriter(Stream output);
}

public sealed class CsvReportExporter(IReportStore s, IAuditLog a) : ReportExporter(s, a)
{
    protected override IReportWriter CreateWriter(Stream output) => new CsvReportWriter(output);
}
`,
      { name: 'Idiomatic C#.cs', src: c`
// 1. A delegate: the creation step is simply a parameter
public sealed class ReportExporter(Func<Stream, IReportWriter> createWriter, IReportStore store) { /* ... */ }

builder.Services.AddSingleton<Func<Stream, IReportWriter>>(_ => stream => new CsvReportWriter(stream));

// 2. A factory interface from DI; .NET ships several
public sealed class NightlyReconciliation(IDbContextFactory<ShopDb> dbFactory)
{
    public async Task RunAsync(CancellationToken ct)
    {
        await using ShopDb db = await dbFactory.CreateDbContextAsync(ct);   // a fresh context per run
        /* ... */
    }
}
builder.Services.AddDbContextFactory<ShopDb>(o => o.UseNpgsql(connectionString));

// 3. Keyed services: pick the implementation by name
builder.Services.AddKeyedSingleton<IReportWriterFactory, CsvWriterFactory>("csv");
builder.Services.AddKeyedSingleton<IReportWriterFactory, ExcelWriterFactory>("xlsx");
// var factory = serviceProvider.GetRequiredKeyedService<IReportWriterFactory>(format);
` },
      c`
TimeSpan timeout = TimeSpan.FromMinutes(5);     // clearer than new TimeSpan(0, 5, 0)
Guid orderId = Guid.CreateVersion7();           // time-ordered ids (.NET 9)

// Named constructors in your own domain: say what is created, validate, normalise
public readonly record struct Money
{
    public decimal Amount { get; }
    public string Currency { get; }

    private Money(decimal amount, string currency) => (Amount, Currency) = (amount, currency);

    public static Money Euros(decimal amount) => new(amount, "EUR");
    public static Money Zero(string currency) => new(0m, currency);
    public static Money FromMinorUnits(long minorUnits, string currency) => new(minorUnits / 100m, currency);
}

var price = Money.Euros(18.90m);
var refund = Money.FromMinorUnits(1500, "EUR");   // a 15 EUR refund, from a payment webhook in cents
`
    ]
  },

  'abstract-factory': {
    details: [
      "The Abstract Factory pattern provides an interface for creating families of related objects without specifying their concrete classes. Where Factory Method varies the creation of one product, Abstract Factory groups the creation of several products that must be used together, guaranteeing that a client always gets a consistent family.",
      "### Structure",
      "The **AbstractFactory** declares one creation method per product type, for example `CreateBlobStore()`, `CreateQueue()` and `CreateSecretStore()`. Each **ConcreteFactory** implements all of them for one family: Azure Blob Storage, Service Bus and Key Vault; or S3, SQS and Secrets Manager; or local files and in-memory queues for development. **AbstractProducts** are the interfaces (`IBlobStore`), **ConcreteProducts** the implementations, and the **Client** uses only the abstractions.",
      "### Trade-offs",
      "Swapping the factory swaps the entire family in one place, and mixing families by accident becomes impossible. The asymmetry is important: adding a new family (Google Cloud) means adding one class, but adding a new product type (a distributed lock) means changing the abstract factory and every concrete factory. The pattern fits when the set of product types is stable and the families vary.",
      "### In modern .NET",
      "Explicit factory classes are less common than they used to be, because the DI container can play the factory role: a configuration value selects which set of registrations to add, and consumers receive `IBlobStore` and `IMessageQueue` directly. EF Core is a familiar example of the idea: `UseSqlServer()` or `UseNpgsql()` swaps a whole family of provider services (SQL generation, type mapping, migrations) consistently."
    ],
    examples: [
      c`
// AbstractFactory: one create method per product in the family
public interface ICloudServices
{
    IBlobStore CreateBlobStore();
    IMessageQueue CreateQueue(string name);
    ISecretStore CreateSecretStore();
}

// ConcreteFactory for one family
public sealed class AzureServices(TokenCredential credential, AzureOptions options) : ICloudServices
{
    public IBlobStore CreateBlobStore() =>
        new AzureBlobStore(new BlobServiceClient(options.BlobUri, credential));
    public IMessageQueue CreateQueue(string name) =>
        new ServiceBusQueue(new ServiceBusClient(options.ServiceBusNamespace, credential), name);
    public ISecretStore CreateSecretStore() =>
        new KeyVaultSecretStore(new SecretClient(options.KeyVaultUri, credential));
}

public sealed class AwsServices(AwsOptions options) : ICloudServices { /* S3, SQS, Secrets Manager */ }

// Client: knows only the abstractions
public sealed class InvoiceArchiver(ICloudServices cloud)
{
    private readonly IBlobStore _blobs = cloud.CreateBlobStore();
    private readonly IMessageQueue _archived = cloud.CreateQueue("invoices-archived");
}
`,
      c`
// One decision at the composition root; nothing else knows which cloud it runs on
ICloudServices cloud = builder.Configuration["Cloud:Provider"] switch
{
    "Azure" => new AzureServices(new DefaultAzureCredential(), azureOptions),
    "AWS" => new AwsServices(awsOptions),
    "Local" => new LocalServices("./data"),          // files and in-memory queues for development
    var other => throw new InvalidOperationException($"Unknown cloud provider '{other}'")
};
builder.Services.AddSingleton(cloud);

// The family stays consistent: you cannot end up with Azure blobs and AWS queues by accident.
`,
      c`
// New requirement: a distributed lock. A new PRODUCT type changes the interface and EVERY factory
public interface ICloudServices
{
    IBlobStore CreateBlobStore();
    IMessageQueue CreateQueue(string name);
    ISecretStore CreateSecretStore();
    IDistributedLock CreateLock(string name);       // new
}
// AzureServices, AwsServices and LocalServices all stop compiling until they implement it.

// A new FAMILY is easy by comparison: one new class, nothing else changes
public sealed class GoogleCloudServices(GcpOptions options) : ICloudServices { /* ... */ }
`,
      c`
// Modern .NET: the container acts as the factory, with one set of registrations per family
public static IServiceCollection AddCloudServices(this IServiceCollection services, IConfiguration config)
{
    switch (config["Cloud:Provider"])
    {
        case "Azure":
            services.AddSingleton<IBlobStore, AzureBlobStore>();
            services.AddSingleton<IMessageQueue, ServiceBusQueue>();
            services.AddSingleton<ISecretStore, KeyVaultSecretStore>();
            break;
        case "AWS":
            services.AddSingleton<IBlobStore, S3BlobStore>();
            services.AddSingleton<IMessageQueue, SqsQueue>();
            services.AddSingleton<ISecretStore, AwsSecretsManagerStore>();
            break;
        default:
            throw new InvalidOperationException("Set Cloud:Provider to Azure or AWS");
    }
    return services;
}
// EF Core works the same way: UseSqlServer() or UseNpgsql() swaps a whole family of provider services.
`
    ]
  },

  'builder': {
    details: [
      "The Builder pattern separates the construction of a complex object from its representation, so the same step-by-step process can create different configurations. It shines when an object has many optional parts, when construction happens in stages, or when rules span several options and must be checked together before the object exists.",
      "### Structure",
      "The **Builder** exposes step methods (`From`, `To`, `AddParcel`, `Express`, `WithSignature`), usually returning itself for fluent chaining. The **ConcreteBuilder** accumulates the configuration and produces the **Product** in `Build()`. An optional **Director** encapsulates a reusable construction recipe, such as 'high-value express shipment', so common configurations are defined once.",
      "### Why use one",
      "Without a builder, objects with many optional settings end up with telescoping constructors (several overloads with growing parameter lists) or one constructor with a long list of positional arguments where `true, null, null, false` means nothing at the call site. A builder names every option where it is used. Its `Build()` method is the natural place to validate combinations, such as 'insured above 500 requires a signature', and to produce an immutable product that is valid from the moment it exists.",
      "### When not to",
      "C# object initializers, `init` accessors and `required` members already handle objects with optional properties and no cross-field rules; adding a builder there is ceremony. .NET itself uses builders where they earn their keep: `WebApplicationBuilder`, `HostApplicationBuilder`, `StringBuilder`, `UriBuilder`, `DbContextOptionsBuilder`, `ConfigurationBuilder`. In tests, **test data builders** apply the same idea to create valid objects with only the relevant values overridden."
    ],
    examples: [
      c`
// Product: immutable once built
public sealed record ShipmentRequest(Address From, Address To, IReadOnlyList<Parcel> Parcels,
    ServiceLevel Service, bool SignatureRequired, decimal? InsuredValue, DateOnly? PickupDate);

// Builder: one step method per option
public sealed class ShipmentRequestBuilder
{
    private Address? _from, _to;
    private readonly List<Parcel> _parcels = [];
    private ServiceLevel _service = ServiceLevel.Standard;
    private bool _signature;
    private decimal? _insuredValue;
    private DateOnly? _pickup;

    public ShipmentRequestBuilder From(Address address) { _from = address; return this; }
    public ShipmentRequestBuilder To(Address address) { _to = address; return this; }
    public ShipmentRequestBuilder AddParcel(decimal weightKg, Dimensions size) { _parcels.Add(new(weightKg, size)); return this; }
    public ShipmentRequestBuilder Express() { _service = ServiceLevel.Express; return this; }
    public ShipmentRequestBuilder WithSignature() { _signature = true; return this; }
    public ShipmentRequestBuilder InsuredFor(decimal value) { _insuredValue = value; return this; }
    public ShipmentRequestBuilder PickUpOn(DateOnly date) { _pickup = date; return this; }

    public ShipmentRequest Build() { /* validation: see below */ }
}

// Director: a reusable construction recipe
public static class ShipmentRecipes
{
    public static ShipmentRequest HighValueExpress(Address from, Address to, Dimensions size, decimal value) =>
        new ShipmentRequestBuilder().From(from).To(to).AddParcel(1m, size)
            .Express().WithSignature().InsuredFor(value).Build();
}
`,
      c`
// Positional arguments: which bool is which, and what does each null mean?
var unclear = new ShipmentRequest(warehouse, customer, parcels, ServiceLevel.Express, true, null, null);

// Builder: every option is named at the call site, and defaults need no placeholders
var request = new ShipmentRequestBuilder()
    .From(warehouse)
    .To(customer)
    .AddParcel(2.4m, Dimensions.Medium)
    .Express()
    .WithSignature()
    .Build();
`,
      c`
public ShipmentRequest Build()
{
    if (_from is null || _to is null)
        throw new InvalidOperationException("Both From and To addresses are required");
    if (_parcels.Count == 0)
        throw new InvalidOperationException("Add at least one parcel");
    if (_insuredValue > 500m && !_signature)
        throw new InvalidOperationException("Shipments insured above 500 EUR require a signature on delivery");
    if (_pickup is { DayOfWeek: DayOfWeek.Sunday })
        throw new InvalidOperationException("The carrier does not collect on Sundays");

    return new ShipmentRequest(_from, _to, [.. _parcels], _service, _signature, _insuredValue, _pickup);
}
// Each step method stays trivial; rules about COMBINATIONS of options live in one place,
// and an invalid ShipmentRequest can never exist.
`,
      c`
// No cross-field rules: the language already does the job, no builder needed
public sealed record CreateCouponRequest
{
    public required string Code { get; init; }
    public required decimal PercentOff { get; init; }
    public DateOnly? ExpiresOn { get; init; }
    public int? MaxRedemptions { get; init; }
}

var coupon = new CreateCouponRequest
{
    Code = "XMAS26",
    PercentOff = 15,
    ExpiresOn = new DateOnly(2026, 12, 26)
};
// Leaving out Code or PercentOff is a compile error (CS9035); optional members keep their defaults.
`,
      c`
// The same idea in tests: valid defaults, override only what this test is about
var order = new OrderBuilder()
    .ForCustomer("cus_381")
    .WithLine("BEANS-1KG", quantity: 3, unitPrice: 18.90m)
    .Shipped()
    .Build();

var ex = Assert.Throws<DomainException>(() => order.Cancel("Changed my mind", now));
Assert.Equal("Shipped orders cannot be cancelled", ex.Message);
`
    ]
  },

  'prototype': {
    details: [
      "The Prototype pattern creates new objects by copying an existing instance, the prototype, instead of constructing them from scratch. It is useful when building an object is expensive (parsing a template, loading configuration, computing defaults), when objects differ only slightly from a few standard configurations, or when the client should not depend on concrete classes.",
      "### Structure",
      "The **Prototype** declares a cloning operation. **ConcretePrototypes** implement it by copying themselves, and the **Client** asks a prototype for a copy and then customises it. A **prototype registry** maps names to preconfigured prototypes, so clients can request 'fragile parcel' or 'Christmas campaign email' by key.",
      "### Deep versus shallow",
      "The central decision is how deep the copy goes. A **shallow** copy duplicates the object but shares everything its fields reference: two carts with the same `List<CartLine>` instance, where adding a line to one changes both. A **deep** copy also duplicates referenced mutable objects. `object.MemberwiseClone` is shallow; immutable members such as strings and records can be shared safely, while mutable collections usually need copying. Make the choice explicit in each clone method.",
      "### In modern C#",
      "Records implement the pattern in the language: `listing with { Price = 15.90m }` produces a copy with some properties changed. The copy is shallow, which is safe and efficient when the record's members are themselves immutable. Avoid `ICloneable`: its `Clone()` returns `object` and does not say whether the copy is deep or shallow, so callers cannot rely on it. Prefer typed methods with explicit names such as `DeepCopy()`, or immutable types where copying is rarely needed at all."
    ],
    examples: [
      c`
// Prototype
public interface IEmailTemplate { IEmailTemplate Clone(); }

// ConcretePrototype: expensive to build (parsed layout, inlined CSS, localised strings)
public sealed class CampaignEmail : IEmailTemplate
{
    public string Subject { get; set; } = "";
    public string HtmlBody { get; private set; } = "";
    public List<string> Tags { get; private set; } = [];
    public Dictionary<string, string> Placeholders { get; private set; } = new();

    public IEmailTemplate Clone() => new CampaignEmail
    {
        Subject = Subject,
        HtmlBody = HtmlBody,                                           // immutable string: safe to share
        Tags = [.. Tags],                                              // a new list
        Placeholders = new Dictionary<string, string>(Placeholders)    // a new dictionary
    };
}

// Client: copies the prototype, then customises the copy
var christmas = (CampaignEmail)baseTemplate.Clone();
christmas.Subject = "Our Christmas coffee selection";
christmas.Tags.Add("xmas-2026");          // the base template's tags are untouched
`,
      c`
public sealed class Cart
{
    public string CustomerId { get; set; } = "";
    public List<CartLine> Lines { get; set; } = [];

    public Cart ShallowCopy() => (Cart)MemberwiseClone();
    public Cart DeepCopy() => new() { CustomerId = CustomerId, Lines = [.. Lines] };   // CartLine is a record
}

// The cart has one line
var savedForLater = cart.ShallowCopy();
cart.Lines.Add(new CartLine("MUG-WHITE", 1));
Console.WriteLine(savedForLater.Lines.Count);   // 2: both carts share ONE list

var snapshot = cart.DeepCopy();
cart.Lines.Clear();
Console.WriteLine(snapshot.Lines.Count);        // 2: the deep copy has its own list
`,
      c`
public sealed record ProductListing(string Sku, string Title, decimal Price, IReadOnlyList<string> Images);

var listing = new ProductListing("BEANS-1KG", "Ethiopia Yirgacheffe, 1 kg", 18.90m, ["front.jpg", "back.jpg"]);
var onSale = listing with { Price = 15.90m, Title = "Sale: Ethiopia Yirgacheffe, 1 kg" };

Console.WriteLine(ReferenceEquals(listing.Images, onSale.Images));   // True: shallow copy
// Safe here because the images list is read-only. With a mutable List<string>,
// editing one listing's images would change the other's too.
`,
      c`
// ICloneable: deep or shallow? The signature cannot say, and every caller needs a cast
public sealed class PriceList : ICloneable
{
    private Dictionary<string, decimal> _prices = new();
    public object Clone() => MemberwiseClone();          // shallow: both copies share _prices
}
var copy = (PriceList)priceList.Clone();

// Say what you mean, with a typed result
public sealed class SeasonalPriceList(Dictionary<string, decimal> prices)
{
    public SeasonalPriceList DeepCopy() => new(new Dictionary<string, decimal>(prices));
}
`,
      c`
public sealed record ParcelSpec(int LengthCm, int WidthCm, int HeightCm, decimal MaxWeightKg, string Service)
{
    public bool Fragile { get; init; }
    public bool Insured { get; init; }
}

// Registry of named prototypes: the warehouse picks a box type by key
public sealed class ParcelTemplates
{
    private readonly Dictionary<string, ParcelSpec> _templates = new()
    {
        ["letterbox"] = new(38, 26, 3, MaxWeightKg: 2, Service: "mailbox"),
        ["small"] = new(30, 20, 10, MaxWeightKg: 5, Service: "standard"),
        ["fragile"] = new(40, 30, 20, MaxWeightKg: 10, Service: "standard") { Fragile = true, Insured = true },
    };

    public ParcelSpec Get(string key) => _templates.TryGetValue(key, out var template)
        ? template                     // immutable record: sharing the prototype is safe
        : throw new KeyNotFoundException($"Unknown parcel template '{key}'");
}

var box = templates.Get("fragile") with { Insured = false };   // customised copy, prototype unchanged
`
    ]
  },

  'lazy-initialization': {
    details: [
      "Lazy initialisation delays creating an object or computing a value until it is first needed. It improves startup time and avoids paying for resources that a particular run never uses, such as a large search index, a rarely used report template, or a connection to an optional service. The challenge is doing it correctly when several threads may ask for the value at the same moment.",
      "### Lazy<T>",
      "`Lazy<T>` wraps a factory and runs it on the first access to `.Value`. Its default mode, `ExecutionAndPublication`, guarantees the factory runs exactly once even under contention: concurrent callers wait and then share the result. `PublicationOnly` lets several threads run the factory and keeps the first result to finish, and `None` provides no thread safety for single-threaded scenarios. A subtle default: in `ExecutionAndPublication` mode, if the factory throws, the exception is cached and rethrown on every later access, so one transient failure at startup can poison the value for the life of the process. `PublicationOnly` does not cache exceptions.",
      "### Lighter options",
      "`LazyInitializer.EnsureInitialized(ref field)` initialises a field on first use without allocating a `Lazy<T>` wrapper object, which matters when many instances (entities in memory, nodes in a tree) each have a lazily created member. For simple single-threaded cases, `field ??= Create()` is enough.",
      "### Dependency injection and async",
      "Microsoft's DI container does not resolve `Lazy<T>` automatically. You can register an open generic adapter, but a need for lazy dependencies often signals that a class has too many responsibilities, or that a factory (`IDbContextFactory`, `IHttpClientFactory`) is the better fit. For asynchronous initialisation, `Lazy<Task<T>>` shares one in-flight task between callers but also caches a faulted task; when retries matter, use a small async-aware wrapper, or `AsyncLazy<T>` from Microsoft.VisualStudio.Threading in code that already uses that library."
    ],
    examples: [
      c`
public sealed class ProductSearch
{
    // Loading the 40 MB search index is expensive: do it once, on first use
    private readonly Lazy<SearchIndex> _index = new(() => SearchIndex.Load("indexes/products.idx"));
    // Default mode: LazyThreadSafetyMode.ExecutionAndPublication

    public IReadOnlyList<Product> Search(string term) => _index.Value.Query(term);
}
// 50 requests arrive together after a cold start: the factory still runs exactly once;
// the other 49 wait, then share the same SearchIndex.
`,
      c`
// Default mode caches a factory exception: one network blip at startup, and every later
// .Value rethrows that same exception until the process restarts
var rates = new Lazy<ExchangeRates>(() => ExchangeRates.Download("https://rates.example/eur.json"));

// PublicationOnly: a failure is not cached, so the next access tries again.
// Under contention several threads may run the factory; the first result to complete wins.
var retryingRates = new Lazy<ExchangeRates>(
    () => ExchangeRates.Download("https://rates.example/eur.json"),
    LazyThreadSafetyMode.PublicationOnly);
`,
      c`
public sealed class Order
{
    private List<DomainEvent>? _events;      // most loaded orders never raise an event

    // Created on first use without a Lazy<T> wrapper object per order
    public List<DomainEvent> Events => LazyInitializer.EnsureInitialized(ref _events);
}
// With 100,000 orders in memory, that avoids 100,000 Lazy<T> allocations.
// Single-threaded code can simply write: public List<DomainEvent> Events => _events ??= [];
`,
      c`
// Microsoft.Extensions.DependencyInjection does not resolve Lazy<T> by itself:
//   InvalidOperationException: Unable to resolve service for type Lazy<IPdfRenderer> ...
// Register an adapter if you really need it:
builder.Services.AddTransient(typeof(Lazy<>), typeof(LazyService<>));

public sealed class LazyService<T>(IServiceProvider sp) : Lazy<T>(sp.GetRequiredService<T>)
    where T : notnull;

// Often the better fix: move the rarely used, expensive dependency into its own class,
// or create it on demand through a factory such as IDbContextFactory or IHttpClientFactory.
`,
      c`
// Lazy<Task<T>>: the first caller starts loading, everyone awaits the same task...
private readonly Lazy<Task<FeatureFlags>> _flags = new(() => FeatureFlags.LoadAsync(http));
public Task<FeatureFlags> GetFlagsAsync() => _flags.Value;
// ...but a faulted task is cached too: one timeout and every later caller gets that failure.

// An async lazy that retries after a failure
public sealed class RetryingAsyncLazy<T>(Func<CancellationToken, Task<T>> factory)
{
    private readonly SemaphoreSlim _gate = new(1, 1);
    private T? _value;
    private bool _hasValue;

    public async Task<T> GetValueAsync(CancellationToken ct)
    {
        if (Volatile.Read(ref _hasValue)) return _value!;
        await _gate.WaitAsync(ct);
        try
        {
            if (!_hasValue) { _value = await factory(ct); Volatile.Write(ref _hasValue, true); }
            return _value!;
        }
        finally { _gate.Release(); }
    }
}
// Code already using Microsoft.VisualStudio.Threading can use its AsyncLazy<T>.
`
    ]
  }
});
