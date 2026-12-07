DN.track({
  id: 'creational',
  title: 'Creational Patterns',
  ns: 'Design.Creational',
  stage: 'Design',
  patterns: true,
  blurb: 'The Gang of Four patterns about creating objects: Singleton, Factory Method, Abstract Factory, Builder and Prototype, plus lazy initialization. Each comes with a modern C# implementation.',
  topics: [
    {
      id: 'singleton',
      title: 'Singleton',
      level: 1,
      tags: ['gof', 'creational', 'lifetime'],
      summary: 'Ensure a class has only one instance and provide a global access point to it. In modern .NET, you almost always get this by registering a service as a singleton in DI rather than hand-coding a static instance.',
      points: [
        '**Participants**: the singleton class with a private constructor and a static accessor.',
        'Thread-safe lazy creation in C#: `Lazy<T>` or a static readonly field (the CLR initialises statics once, thread-safely).',
        'A hand-coded singleton is global state: hidden dependencies, hard to replace in tests.',
        'A DI singleton gives one instance per container while keeping dependencies explicit and swappable.',
        'Singletons must be thread-safe, since every request shares them.'
      ],
      use: [
        'Exactly one instance must coordinate a shared resource (a connection multiplexer, a cache, a clock).',
        'The object is expensive to create and stateless or thread-safe.'
      ],
      avoid: [
        'You only want convenient global access; inject the dependency instead.',
        'The object holds per-user or per-request state.'
      ],
      code: [{ name: 'Classic.cs', src: c`
public sealed class AppSettings
{
    private static readonly Lazy<AppSettings> _instance = new(() => new AppSettings());
    public static AppSettings Instance => _instance.Value;     // thread-safe, created on first use

    private AppSettings()
    {
        Values = File.Exists("settings.json")
            ? JsonSerializer.Deserialize<Dictionary<string, string>>(File.ReadAllText("settings.json"))!
            : [];
    }

    public IReadOnlyDictionary<string, string> Values { get; }
}

var region = AppSettings.Instance.Values.GetValueOrDefault("region");
` }, { name: 'Modern (DI).cs', src: c`
public sealed class ExchangeRateCache
{
    private readonly ConcurrentDictionary<string, decimal> _rates = new();
    public decimal? Get(string pair) => _rates.TryGetValue(pair, out var r) ? r : null;
    public void Set(string pair, decimal rate) => _rates[pair] = rate;
}

builder.Services.AddSingleton<ExchangeRateCache>();            // one instance per app, still injectable

public sealed class PricingService(ExchangeRateCache rates) { /* ... */ }
` }],
      real: '`TimeProvider.System`, `ArrayPool<T>.Shared`, `Comparer<T>.Default` and `HttpClient` handlers in `IHttpClientFactory` are all single shared instances. In ASP.NET Core, `AddSingleton` is the idiomatic singleton.',
      qa: [
        ['What is the simplest thread-safe singleton in C#?', 'A static readonly field initialised inline, or a Lazy<T>; the CLR guarantees static initialisation runs once, and Lazy<T> defaults to thread-safe creation.'],
        ['Why is a DI-registered singleton usually better than the classic pattern?', 'Consumers receive it through constructors, so the dependency is explicit and can be replaced with a fake in tests, while the container still guarantees one instance.']
      ],
      related: ['dependency-injection', 'lazy-initialization', 'service-locator', 'flyweight']
    },
    {
      id: 'factory-method',
      title: 'Factory Method',
      level: 2,
      tags: ['gof', 'creational', 'polymorphism'],
      summary: 'Define an interface for creating an object, but let subclasses (or implementations) decide which concrete class to instantiate. The creator works with the product through its abstraction.',
      points: [
        '**Participants**: Product (interface), ConcreteProduct, Creator (declares the factory method), ConcreteCreator (overrides it).',
        'The creator usually contains logic that uses the product; only the creation step varies.',
        'In C#, the "factory method" is often a delegate (`Func<T>`) or a factory interface injected through DI instead of a subclass.',
        'Static factory methods (`TimeSpan.FromMinutes`, `Guid.NewGuid`, `Result.Ok`) are a related, simpler idiom: named constructors.'
      ],
      use: [
        'A class cannot know in advance which concrete type it must create.',
        'You want subclasses or configuration to choose the product while the surrounding workflow stays the same.'
      ],
      avoid: [
        'There is only one product type; just call its constructor.',
        'A simple `switch` in one factory function is enough.'
      ],
      code: [{ name: 'GoF style.cs', src: c`
public interface IReportExporter
{
    string Extension { get; }
    byte[] Export(Report report);
}

public sealed class PdfExporter : IReportExporter { public string Extension => "pdf"; public byte[] Export(Report r) => []; }
public sealed class CsvExporter : IReportExporter { public string Extension => "csv"; public byte[] Export(Report r) => Encoding.UTF8.GetBytes(r.ToCsv()); }

public abstract class ReportJob                      // Creator
{
    protected abstract IReportExporter CreateExporter();   // the factory method

    public async Task RunAsync(Report report, IFileStore files)
    {
        var exporter = CreateExporter();
        var bytes = exporter.Export(report);
        await files.SaveAsync($"{report.Name}.{exporter.Extension}", bytes);
    }
}

public sealed class MonthlyFinanceJob : ReportJob { protected override IReportExporter CreateExporter() => new PdfExporter(); }
public sealed class DataTeamJob      : ReportJob { protected override IReportExporter CreateExporter() => new CsvExporter(); }
` }, { name: 'Idiomatic C#.cs', src: c`
// The factory method as an injected delegate
public sealed class ReportJob(Func<string, IReportExporter> exporterFor, IFileStore files)
{
    public async Task RunAsync(Report report, string format)
    {
        var exporter = exporterFor(format);
        await files.SaveAsync($"{report.Name}.{exporter.Extension}", exporter.Export(report));
    }
}

builder.Services.AddKeyedSingleton<IReportExporter, PdfExporter>("pdf");
builder.Services.AddKeyedSingleton<IReportExporter, CsvExporter>("csv");
builder.Services.AddSingleton<Func<string, IReportExporter>>(sp =>
    format => sp.GetRequiredKeyedService<IReportExporter>(format));
` }],
      real: '`DbProviderFactory.CreateConnection()`, `WebRequest.Create()` (legacy), `IHttpClientFactory.CreateClient()` and `ILoggerFactory.CreateLogger()` are factory methods. `Stream` subclasses expose factory-like `File.Open` helpers.',
      qa: [['What is the difference between Factory Method and a simple factory function?', 'Factory Method is a polymorphic hook: subclasses or implementations override the creation step used by a larger workflow. A simple factory is one function choosing a type, usually with a switch.']],
      related: ['abstract-factory', 'template-method', 'dependency-injection']
    },
    {
      id: 'abstract-factory',
      title: 'Abstract Factory',
      level: 2,
      tags: ['gof', 'creational', 'families'],
      summary: 'Provide an interface for creating families of related objects without specifying their concrete classes, so products from one family are always used together.',
      points: [
        '**Participants**: AbstractFactory (create methods for each product), ConcreteFactory per family, AbstractProduct and ConcreteProduct types, Client.',
        'Swapping the factory swaps the whole family at once: all-Azure vs all-AWS, light vs dark UI widgets, SQL Server vs PostgreSQL.',
        'Adding a new product type means changing every factory; adding a new family is easy.',
        'Often implemented as several DI registrations chosen by configuration.'
      ],
      use: [
        'A system must work with several families of related products that must not be mixed.',
        'You want to switch an entire platform or provider by configuration.'
      ],
      avoid: [
        'Products are independent and can be mixed freely.',
        'You have a single family; DI registrations alone are enough.'
      ],
      code: [{ src: c`
public interface IBlobStore { Task UploadAsync(string name, Stream data, CancellationToken ct); }
public interface IQueue { Task SendAsync(string message, CancellationToken ct); }

public interface ICloudFactory              // abstract factory
{
    IBlobStore CreateBlobStore();
    IQueue CreateQueue();
}

public sealed class AzureFactory(IConfiguration cfg) : ICloudFactory
{
    public IBlobStore CreateBlobStore() => new AzureBlobStore(cfg["Azure:Storage"]!);
    public IQueue CreateQueue() => new ServiceBusQueue(cfg["Azure:ServiceBus"]!);
}

public sealed class AwsFactory(IConfiguration cfg) : ICloudFactory
{
    public IBlobStore CreateBlobStore() => new S3BlobStore(cfg["Aws:Bucket"]!);
    public IQueue CreateQueue() => new SqsQueue(cfg["Aws:QueueUrl"]!);
}

// Client code never mixes Azure blobs with AWS queues
public sealed class InvoiceArchiver(ICloudFactory cloud)
{
    private readonly IBlobStore _blobs = cloud.CreateBlobStore();
    private readonly IQueue _queue = cloud.CreateQueue();

    public async Task ArchiveAsync(Invoice invoice, CancellationToken ct)
    {
        await _blobs.UploadAsync($"{invoice.Id}.pdf", invoice.ToPdf(), ct);
        await _queue.SendAsync($"archived:{invoice.Id}", ct);
    }
}

builder.Services.AddSingleton<ICloudFactory>(sp =>
    builder.Configuration["Cloud"] == "aws"
        ? ActivatorUtilities.CreateInstance<AwsFactory>(sp)
        : ActivatorUtilities.CreateInstance<AzureFactory>(sp));
` }],
      real: '`DbProviderFactory` is a textbook abstract factory: `SqlClientFactory` and `NpgsqlFactory` create matching connections, commands, parameters and adapters.',
      qa: [['What is the main trade-off of Abstract Factory?', 'Adding a new family is easy (one new factory), but adding a new product type requires changing the factory interface and every concrete factory.']],
      related: ['factory-method', 'bridge', 'dependency-injection']
    },
    {
      id: 'builder',
      title: 'Builder',
      level: 1,
      tags: ['gof', 'creational', 'fluent'],
      summary: 'Separate the construction of a complex object from its representation, building it step by step. In C# this usually appears as a fluent builder that validates and then produces an immutable result.',
      points: [
        '**Participants**: Builder (step methods), ConcreteBuilder, optional Director (a reusable construction recipe), Product.',
        'Avoids telescoping constructors with many optional parameters.',
        'The `Build()` step is the right place to validate that the combination of options is valid.',
        'Object initializers and records with `required` members cover simple cases without a builder.',
        'Test data builders apply the same idea to tests.'
      ],
      use: [
        'Construction has many optional parts, ordering rules or validation across parts.',
        'You want an immutable result but a convenient, readable way to configure it.'
      ],
      avoid: [
        'An object initializer or a record with a few parameters is already clear.'
      ],
      code: [{ src: c`
public sealed record EmailMessage(string From, IReadOnlyList<string> To, string Subject, string Body, bool IsHtml, IReadOnlyList<Attachment> Attachments);

public sealed class EmailBuilder
{
    private string? _from;
    private readonly List<string> _to = [];
    private string _subject = "";
    private string _body = "";
    private bool _html;
    private readonly List<Attachment> _attachments = [];

    public EmailBuilder From(string address) { _from = address; return this; }
    public EmailBuilder To(params string[] addresses) { _to.AddRange(addresses); return this; }
    public EmailBuilder Subject(string subject) { _subject = subject; return this; }
    public EmailBuilder HtmlBody(string html) { _body = html; _html = true; return this; }
    public EmailBuilder TextBody(string text) { _body = text; _html = false; return this; }
    public EmailBuilder Attach(string name, byte[] data) { _attachments.Add(new(name, data)); return this; }

    public EmailMessage Build()
    {
        if (_from is null) throw new InvalidOperationException("Sender is required.");
        if (_to.Count == 0) throw new InvalidOperationException("At least one recipient is required.");
        if (_attachments.Sum(a => a.Data.Length) > 10_000_000) throw new InvalidOperationException("Attachments exceed 10 MB.");
        return new EmailMessage(_from, _to.ToArray(), _subject, _body, _html, _attachments.ToArray());
    }
}

var email = new EmailBuilder()
    .From("shop@example.com")
    .To("ana@example.com")
    .Subject("Your invoice")
    .HtmlBody("<p>Thanks for your order!</p>")
    .Attach("invoice.pdf", pdfBytes)
    .Build();
` }],
      real: '`StringBuilder`, `WebApplication.CreateBuilder()` / `WebApplicationBuilder`, `HostApplicationBuilder`, `UriBuilder`, `ConfigurationBuilder`, `DbContextOptionsBuilder` and EF Core `ModelBuilder` are builders.',
      qa: [['What problem does Builder solve compared with constructors?', 'It replaces long or telescoping constructors with readable step-by-step configuration, and validates the full combination of options before creating the (often immutable) product.']],
      related: ['test-data', 'abstract-factory', 'composite']
    },
    {
      id: 'prototype',
      title: 'Prototype',
      level: 2,
      tags: ['gof', 'creational', 'cloning'],
      summary: 'Create new objects by copying an existing instance (the prototype) instead of building them from scratch. Useful when configuration is expensive or the exact type is only known at run time.',
      points: [
        '**Participants**: Prototype (declares `Clone`), ConcretePrototype, Client that asks a prototype to clone itself.',
        'Decide deep vs shallow copying explicitly. `MemberwiseClone` is shallow: reference fields are shared.',
        'C# records give you prototype-style copies with `with` expressions (shallow).',
        'Avoid `ICloneable`: it does not say whether the copy is deep or shallow and returns `object`.',
        'A registry of named prototypes lets you create preconfigured objects by key.'
      ],
      use: [
        'Creating an object is costly (parsing, lookups) and you need many similar copies.',
        'You need copies of objects whose concrete type you do not know statically.'
      ],
      avoid: [
        'Objects have complex graphs with cycles or external resources (sockets, handles) that cannot be cloned safely.'
      ],
      code: [{ src: c`
public sealed class DocumentTemplate
{
    public required string Title { get; set; }
    public List<string> Sections { get; init; } = [];
    public Dictionary<string, string> Styles { get; init; } = [];

    public DocumentTemplate DeepClone() => new()
    {
        Title = Title,
        Sections = [..Sections],                          // copy the list
        Styles = new Dictionary<string, string>(Styles)   // copy the dictionary
    };
}

public sealed class TemplateRegistry
{
    private readonly Dictionary<string, DocumentTemplate> _prototypes = new()
    {
        ["invoice"] = new() { Title = "Invoice", Sections = ["Header", "Lines", "Totals"], Styles = { ["font"] = "Inter" } },
        ["quote"]   = new() { Title = "Quote",   Sections = ["Header", "Lines", "Validity"] }
    };

    public DocumentTemplate Create(string key) => _prototypes[key].DeepClone();
}

var doc = registry.Create("invoice");
doc.Sections.Add("Payment terms");                     // the prototype is unchanged

// Records: prototype-style copy with modifications
public record ShippingRule(string Country, decimal Rate, bool Express);
var vn = new ShippingRule("VN", 2.5m, false);
var vnExpress = vn with { Express = true, Rate = 6m };
` }],
      real: '`MemberwiseClone`, record `with` expressions, `Array.Clone()` and the `DataTable.Copy()`/`Clone()` pair implement copying. The `JsonNode.DeepClone()` method (.NET 8) is a deep prototype copy.',
      qa: [['What is the risk of using MemberwiseClone for Prototype?', 'It makes a shallow copy: reference-type fields are shared between the original and the clone, so mutating a list in one affects the other.']],
      related: ['records-immutability', 'memento', 'flyweight']
    },
    {
      id: 'lazy-initialization',
      title: 'Lazy Initialization',
      level: 2,
      tags: ['creational', 'lazy', 'performance'],
      summary: 'Delay creating an expensive object until it is first needed. `Lazy<T>` handles thread safety for you, and the pattern is everywhere in .NET from DI to EF Core.',
      points: [
        '`Lazy<T>` defaults to `LazyThreadSafetyMode.ExecutionAndPublication`: the factory runs once even under contention.',
        'If the factory throws, `Lazy<T>` caches the exception by default; use `PublicationOnly` mode when you want retries.',
        '`LazyInitializer.EnsureInitialized` avoids allocating a `Lazy<T>` wrapper.',
        'Injecting `Lazy<T>` is not built into Microsoft DI; register it yourself if needed, or rethink the dependency.',
        'Async lazy: `Lazy<Task<T>>` works but caches failures; libraries like Microsoft.VisualStudio.Threading offer `AsyncLazy<T>`.'
      ],
      use: ['Creation is expensive and the object may not be needed on every code path.', 'Startup time matters and work can be deferred.'],
      avoid: ['The object is always needed; lazy creation only moves the cost and adds complexity.'],
      code: [{ src: c`
public sealed class GeoService
{
    private readonly Lazy<GeoDatabase> _db = new(() => GeoDatabase.Load("GeoLite2-City.mmdb"));

    public string? CountryOf(IPAddress ip) => _db.Value.Lookup(ip)?.Country;   // loaded on first call
}

// Allocation-free variant
private static Regex? _slug;
static Regex Slug => LazyInitializer.EnsureInitialized(ref _slug, () => new Regex("[^a-z0-9]+", RegexOptions.Compiled));

// Lazy async value (note: a failure is cached)
private readonly Lazy<Task<Config>> _config = new(() => LoadConfigAsync());
public Task<Config> GetConfigAsync() => _config.Value;
` }],
      real: 'Static field initialisation, `Lazy<T>`, EF Core lazy-loading proxies, `IOptions<T>.Value` (bound on first access) and `IEnumerable<T>` iterators are all lazy.',
      qa: [['What happens if the factory of a default Lazy<T> throws?', 'The exception is cached, and every later access to Value rethrows it; use LazyThreadSafetyMode.PublicationOnly if you want later accesses to retry.']],
      related: ['singleton', 'proxy', 'deferred-execution']
    }
  ]
});
