DN.track({
  id: 'structural',
  title: 'Structural Patterns',
  ns: 'Design.Structural',
  stage: 'Design',
  patterns: true,
  blurb: 'How classes and objects are composed into larger structures: Adapter, Bridge, Composite, Decorator, Facade, Flyweight and Proxy, with the places .NET itself uses them.',
  topics: [
    {
      id: 'adapter',
      title: 'Adapter',
      level: 1,
      tags: ['gof', 'structural', 'wrapper', 'integration'],
      summary: 'Convert the interface of a class into another interface clients expect. An adapter lets your code work with a third-party or legacy API through an interface you own.',
      points: [
        '**Participants**: Target (the interface your code wants), Adaptee (the existing API), Adapter (implements Target, calls Adaptee), Client.',
        'Object adapters wrap an instance (composition); class adapters inherit from the adaptee (rare in C#).',
        'Adapters are the outer ring of hexagonal and clean architectures: they translate between your domain and external systems.',
        'Keep adapters thin: translation only, no business rules.'
      ],
      use: [
        'You must use an existing class whose interface does not match what your code needs.',
        'You want to isolate a vendor SDK so it can be replaced or faked in tests.'
      ],
      avoid: ['You control both sides and can simply change the interface.'],
      code: [{ src: c`
// Target: the interface our domain wants
public interface ISmsSender
{
    Task SendAsync(PhoneNumber to, string text, CancellationToken ct);
}

// Adaptee: a vendor SDK with a different shape
public sealed class TwilioLikeClient
{
    public Task<VendorResponse> CreateMessageAsync(string from, string to, string body) => Task.FromResult(new VendorResponse(true, null));
}

// Adapter
public sealed class VendorSmsAdapter(TwilioLikeClient client, IOptions<SmsOptions> options) : ISmsSender
{
    public async Task SendAsync(PhoneNumber to, string text, CancellationToken ct)
    {
        var response = await client.CreateMessageAsync(options.Value.SenderNumber, to.E164, text);
        if (!response.Ok) throw new SmsDeliveryException(response.Error);
    }
}

builder.Services.AddSingleton<ISmsSender, VendorSmsAdapter>();
` }],
      real: '`StreamReader` adapts a byte `Stream` to a text reader; `TextWriter.Synchronized`, `Task.FromResult` wrappers and `ReadOnlyCollection<T>` adapt one interface to another. `DbDataAdapter` is literally named after the pattern.',
      qa: [['How does Adapter differ from Facade?', 'Adapter makes one existing interface match another interface the client expects; Facade provides a new, simpler interface over a whole subsystem.']],
      related: ['facade', 'hexagonal-architecture', 'bridge', 'decorator']
    },
    {
      id: 'bridge',
      title: 'Bridge',
      level: 3,
      tags: ['gof', 'structural', 'abstraction'],
      summary: 'Decouple an abstraction from its implementation so the two can vary independently. Instead of a class explosion (`PdfInvoice`, `HtmlInvoice`, `PdfReceipt`...), compose an abstraction hierarchy with an implementation hierarchy.',
      points: [
        '**Participants**: Abstraction (holds a reference to Implementor), RefinedAbstraction, Implementor (interface), ConcreteImplementor.',
        'Prevents the N x M subclass explosion when two dimensions vary.',
        'It looks like Strategy in code; the difference is intent: Bridge is a structural split decided up front, Strategy swaps an algorithm.',
        'Platform abstractions (UI toolkits, logging providers, database providers) are typical bridges.'
      ],
      use: ['Two independent dimensions vary (document type and output format, shape and renderer).', 'You want to switch implementations at run time without touching the abstraction hierarchy.'],
      avoid: ['Only one dimension varies; a single interface is enough.'],
      code: [{ src: c`
// Implementor: how to render
public interface IRenderer
{
    void Heading(string text);
    void Line(string label, decimal amount);
    byte[] Finish();
}

public sealed class PdfRenderer : IRenderer { /* uses a PDF library */ public void Heading(string t) { } public void Line(string l, decimal a) { } public byte[] Finish() => []; }
public sealed class HtmlRenderer : IRenderer
{
    private readonly StringBuilder _sb = new();
    public void Heading(string t) => _sb.Append($"<h1>{t}</h1>");
    public void Line(string l, decimal a) => _sb.Append($"<p>{l}: {a:C}</p>");
    public byte[] Finish() => Encoding.UTF8.GetBytes(_sb.ToString());
}

// Abstraction: what to render
public abstract class Document(IRenderer renderer)
{
    protected IRenderer Renderer { get; } = renderer;
    public abstract byte[] Render();
}

public sealed class Invoice(IRenderer r, Order order) : Document(r)
{
    public override byte[] Render()
    {
        Renderer.Heading($"Invoice {order.Number}");
        foreach (var l in order.Lines) Renderer.Line(l.Sku, l.Total);
        Renderer.Line("Total", order.Total);
        return Renderer.Finish();
    }
}

public sealed class Receipt(IRenderer r, Payment payment) : Document(r)
{
    public override byte[] Render()
    {
        Renderer.Heading("Receipt");
        Renderer.Line("Paid", payment.Amount);
        return Renderer.Finish();
    }
}

byte[] html = new Invoice(new HtmlRenderer(), order).Render();   // 2 documents x 2 renderers, 4 classes not 4 x subclasses
` }],
      real: '`ILogger` (abstraction) over logging providers (implementations), and ADO.NET\'s `DbConnection` over provider-specific drivers follow the Bridge idea.',
      qa: [['What problem does Bridge prevent?', 'A combinatorial explosion of subclasses when two dimensions vary (for example document types x output formats), by composing the two hierarchies instead of multiplying them.']],
      related: ['strategy', 'adapter', 'abstract-factory']
    },
    {
      id: 'composite',
      title: 'Composite',
      level: 2,
      tags: ['gof', 'structural', 'tree'],
      summary: 'Compose objects into tree structures and let clients treat individual objects (leaves) and groups (composites) uniformly through the same interface.',
      points: [
        '**Participants**: Component (common interface), Leaf, Composite (holds child components and delegates to them), Client.',
        'Recursive operations (total price, render, validate) become simple: a composite sums or forwards to its children.',
        'Natural fit for menus, file systems, org charts, UI trees, product bundles, rule trees.',
        'Decide where child-management methods (`Add`, `Remove`) live: on the composite only (safer) or on the component (more uniform).'
      ],
      use: ['You need to represent part-whole hierarchies.', 'Clients should not care whether they deal with a single item or a group.'],
      avoid: ['The structure is flat; a list is enough.'],
      code: [{ src: c`
public interface ICatalogItem
{
    string Name { get; }
    decimal Price { get; }
}

public sealed record Product(string Name, decimal Price) : ICatalogItem;

public sealed class Bundle(string name, decimal discount = 0m) : ICatalogItem
{
    private readonly List<ICatalogItem> _items = [];
    public string Name { get; } = name;
    public decimal Price => _items.Sum(i => i.Price) * (1 - discount);   // recursive
    public Bundle Add(ICatalogItem item) { _items.Add(item); return this; }
}

var desk = new Bundle("Home office", discount: 0.1m)
    .Add(new Product("Desk", 300m))
    .Add(new Product("Chair", 150m))
    .Add(new Bundle("Cable kit").Add(new Product("HDMI", 10m)).Add(new Product("USB-C", 15m)));

Console.WriteLine(desk.Price);   // (300 + 150 + 25) * 0.9 = 427.5
` }],
      real: 'Expression trees (`Expression` nodes containing child expressions), Blazor and WPF UI trees, `IConfiguration` sections, and `CompositeChangeToken` / `CompositeFileProvider` use Composite.',
      qa: [['What is the key benefit of Composite?', 'Clients treat single objects and groups of objects uniformly through one interface, and recursive operations work naturally over the tree.']],
      related: ['visitor', 'iterator', 'interpreter', 'decorator']
    },
    {
      id: 'decorator',
      title: 'Decorator',
      level: 2,
      tags: ['gof', 'structural', 'wrapper', 'cross-cutting'],
      summary: 'Attach extra responsibilities to an object dynamically by wrapping it in another object with the same interface. Decorators stack: caching around logging around the real repository.',
      points: [
        '**Participants**: Component (interface), ConcreteComponent, Decorator (implements Component and wraps one).',
        'Each decorator adds one concern: caching, logging, retries, metrics, authorization, validation.',
        'Order matters: a cache decorator outside a logging decorator logs only cache misses.',
        'Register with Scrutor `Decorate<,>()` or a factory registration in DI.',
        'Middleware, MediatR behaviors and `DelegatingHandler` are decorator chains.'
      ],
      use: ['You want to add behaviour to some objects without changing their class.', 'Cross-cutting concerns should be composable and removable.'],
      avoid: ['The interface is very wide, so every decorator must forward many members.', 'The behaviour belongs inside the class itself.'],
      code: [{ src: c`
public interface IProductRepository
{
    Task<Product?> GetAsync(int id, CancellationToken ct);
}

public sealed class EfProductRepository(ShopDb db) : IProductRepository
{
    public Task<Product?> GetAsync(int id, CancellationToken ct) => db.Products.FindAsync([id], ct).AsTask();
}

public sealed class CachedProductRepository(IProductRepository inner, HybridCache cache) : IProductRepository
{
    public async Task<Product?> GetAsync(int id, CancellationToken ct) =>
        await cache.GetOrCreateAsync($"product:{id}", async token => await inner.GetAsync(id, token), cancellationToken: ct);
}

public sealed class TimedProductRepository(IProductRepository inner, ILogger<TimedProductRepository> log) : IProductRepository
{
    public async Task<Product?> GetAsync(int id, CancellationToken ct)
    {
        var start = Stopwatch.GetTimestamp();
        try { return await inner.GetAsync(id, ct); }
        finally { log.LogDebug("GetAsync({Id}) took {Ms}ms", id, Stopwatch.GetElapsedTime(start).TotalMilliseconds); }
    }
}

// Timed -> Cached -> Ef
builder.Services.AddScoped<IProductRepository, EfProductRepository>();
builder.Services.Decorate<IProductRepository, CachedProductRepository>();
builder.Services.Decorate<IProductRepository, TimedProductRepository>();
` }],
      real: '`Stream` wrappers are the classic example: `GZipStream`, `CryptoStream` and `BufferedStream` wrap another `Stream`. `DelegatingHandler` chains in `HttpClient` and ASP.NET Core middleware are decorators too.',
      qa: [['How is Decorator different from inheritance for adding behaviour?', 'Decorators wrap objects at run time and can be combined in any order and number, while subclassing fixes one combination at compile time and multiplies classes.']],
      related: ['proxy', 'chain-of-responsibility', 'scrutor', 'middleware', 'composite']
    },
    {
      id: 'facade',
      title: 'Facade',
      level: 1,
      tags: ['gof', 'structural', 'simplify'],
      summary: 'Provide a single, simplified interface to a complex subsystem. Clients call one method; the facade coordinates the many classes behind it.',
      points: [
        '**Participants**: Facade, the subsystem classes, Client.',
        'Reduces coupling: clients depend on the facade, not on every subsystem class.',
        'The subsystem stays accessible for advanced callers; the facade does not hide it completely.',
        'Application services and use-case handlers often act as facades over the domain and infrastructure.',
        'Beware of god facades that grow to contain business logic.'
      ],
      use: ['A subsystem is complex and most clients need only a common workflow.', 'You want a clean entry point to a legacy or third-party library.'],
      avoid: ['The facade would just forward every call one-to-one.'],
      code: [{ src: c`
public sealed class CheckoutFacade(
    ICartRepository carts,
    IInventoryService inventory,
    IPaymentGateway payments,
    IOrderRepository orders,
    IEmailSender email)
{
    public async Task<CheckoutResult> CheckoutAsync(Guid cartId, string cardToken, CancellationToken ct)
    {
        var cart = await carts.GetAsync(cartId, ct) ?? throw new NotFoundException("Cart");
        if (!await inventory.ReserveAsync(cart.Lines, ct)) return CheckoutResult.OutOfStock;

        var payment = await payments.ChargeAsync(cart.Total, cardToken, ct);
        if (!payment.Succeeded)
        {
            await inventory.ReleaseAsync(cart.Lines, ct);
            return CheckoutResult.PaymentDeclined;
        }

        var order = Order.FromCart(cart, payment.TransactionId);
        await orders.AddAsync(order, ct);
        await email.SendAsync(cart.CustomerEmail, $"Order {order.Number} confirmed", ct);
        return CheckoutResult.Success(order.Id);
    }
}

// The controller depends on one class, not five
app.MapPost("/checkout/{cartId:guid}", async (Guid cartId, CheckoutRequest req, CheckoutFacade checkout, CancellationToken ct) =>
    await checkout.CheckoutAsync(cartId, req.CardToken, ct));
` }],
      real: '`File.ReadAllText` hides `FileStream`, `StreamReader` and encoding detection; `WebApplication.CreateBuilder` hides configuration, logging, DI and Kestrel setup; `HttpClient.GetFromJsonAsync` hides request, response and deserialization.',
      qa: [['Does a Facade prevent clients from using the subsystem directly?', 'No. It offers a simpler entry point for common tasks; advanced clients can still use the subsystem classes when they need more control.']],
      related: ['adapter', 'mediator', 'srp']
    },
    {
      id: 'flyweight',
      title: 'Flyweight',
      level: 3,
      tags: ['gof', 'structural', 'memory', 'sharing'],
      summary: 'Share fine-grained objects to support large numbers of them efficiently. Split state into **intrinsic** (shared, immutable) and **extrinsic** (supplied by the caller each time).',
      points: [
        '**Participants**: Flyweight (shared, immutable intrinsic state), FlyweightFactory (caches and returns shared instances), Client (keeps extrinsic state).',
        'Saves memory when many objects repeat the same data: glyphs in a text editor, tiles in a game map, repeated strings.',
        'Flyweights must be immutable because many clients share them.',
        'Trade-off: less memory, a little more complexity and lookup cost.'
      ],
      use: ['An application creates huge numbers of objects with mostly identical state.', 'Memory or GC pressure is a measured problem.'],
      avoid: ['Objects are few or mostly unique.'],
      code: [{ src: c`
// Intrinsic, shared state
public sealed record TreeType(string Species, string Color, byte[] Texture);

public sealed class TreeTypeFactory
{
    private readonly ConcurrentDictionary<(string, string), TreeType> _types = new();
    public TreeType Get(string species, string color) =>
        _types.GetOrAdd((species, color), k => new TreeType(k.Item1, k.Item2, LoadTexture(k.Item1)));
    private static byte[] LoadTexture(string species) => new byte[1_000_000];   // 1 MB each
}

// Extrinsic state: position, unique per tree
public readonly record struct Tree(float X, float Y, TreeType Type);

var factory = new TreeTypeFactory();
var forest = new List<Tree>(1_000_000);
for (int i = 0; i < 1_000_000; i++)
    forest.Add(new Tree(Random.Shared.NextSingle() * 1000, Random.Shared.NextSingle() * 1000,
        factory.Get(i % 2 == 0 ? "Oak" : "Pine", "Green")));
// 1,000,000 trees but only 2 textures in memory
` }],
      real: 'String interning (`string.Intern`, literals in one assembly share one instance), cached boxed values such as `Task.CompletedTask` and cached small `Task<bool>` results, and `ArrayPool<T>` buffers apply the flyweight idea.',
      qa: [['What is the difference between intrinsic and extrinsic state in Flyweight?', 'Intrinsic state is shared and immutable inside the flyweight; extrinsic state varies per use and is kept by the client and passed in when needed.']],
      related: ['array-pool-object-pool', 'singleton', 'prototype']
    },
    {
      id: 'proxy',
      title: 'Proxy',
      level: 2,
      tags: ['gof', 'structural', 'surrogate', 'lazy', 'remote'],
      summary: 'Provide a surrogate or placeholder for another object to control access to it. The proxy has the same interface as the real subject but adds lazy loading, access control, remoting or caching.',
      points: [
        '**Participants**: Subject (interface), RealSubject, Proxy (holds or creates the real subject and controls access).',
        '**Virtual proxy**: creates the expensive object lazily. **Protection proxy**: checks permissions. **Remote proxy**: hides network calls. **Caching proxy**: stores results.',
        'Structurally similar to Decorator; the intent differs: a proxy controls access, a decorator adds behaviour.',
        'Generated proxies power mocking libraries, EF Core lazy loading and RPC clients.'
      ],
      use: ['Access to an object must be controlled, delayed, or happen across a boundary.', 'You want clients to stay unaware of the extra mechanics.'],
      avoid: ['The indirection adds latency or hides costly remote calls that callers should know about.'],
      code: [{ src: c`
public interface IDocumentStore
{
    Task<Document> OpenAsync(Guid id, CancellationToken ct);
}

// Protection proxy
public sealed class AuthorizedDocumentStore(IDocumentStore inner, ICurrentUser user, IAclService acl) : IDocumentStore
{
    public async Task<Document> OpenAsync(Guid id, CancellationToken ct)
    {
        if (!await acl.CanReadAsync(user.Id, id, ct))
            throw new UnauthorizedAccessException($"User {user.Id} cannot read document {id}.");
        return await inner.OpenAsync(id, ct);
    }
}

// Virtual proxy: delay loading a large image until it is drawn
public interface IImage { void Draw(Canvas c); }

public sealed class LazyImage(string path) : IImage
{
    private readonly Lazy<Bitmap> _bitmap = new(() => Bitmap.Load(path));
    public void Draw(Canvas c) => c.DrawBitmap(_bitmap.Value);
}
` }],
      real: 'EF Core lazy-loading proxies, Castle DynamicProxy (used by Moq and NSubstitute), `DispatchProxy`, gRPC and Refit generated clients (remote proxies), and WCF channels are proxies.',
      qa: [['How does Proxy differ from Decorator if both wrap an object with the same interface?', 'The intent: a Proxy controls access to the subject (lazy creation, permissions, remoting), while a Decorator adds new behaviour and is designed to be stacked.']],
      related: ['decorator', 'lazy-initialization', 'refit', 'adapter']
    }
  ]
});
