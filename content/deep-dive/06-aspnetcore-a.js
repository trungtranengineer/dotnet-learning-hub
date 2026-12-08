DN.deepDive({
  'hosting-program': {
    details: [
      "Every ASP.NET Core app is hosted by the **Generic Host**, an object that owns configuration, logging, dependency injection, the app's lifetime and any hosted services. For web apps, `WebApplication` wraps the host and adds Kestrel (the built-in, cross-platform web server), routing and the middleware pipeline. `Program.cs` is where you assemble all of this, usually in under a hundred lines.",
      "### Two phases: build, then run",
      "`WebApplication.CreateBuilder(args)` gives you a builder with defaults: configuration from `appsettings.json`, `appsettings.{Environment}.json`, user secrets in Development, environment variables and command-line arguments; console and debug logging; and an empty service collection. You register services on `builder.Services`, then call `builder.Build()`, which creates the DI container and freezes it. After that you configure the request pipeline with `app.Use...` and endpoints with `app.Map...`, and finally `app.Run()` starts Kestrel and blocks until shutdown.",
      "### Environments",
      "`ASPNETCORE_ENVIRONMENT` (or `DOTNET_ENVIRONMENT`) names the environment, typically Development, Staging or Production (the default). It selects the environment-specific settings file and lets code enable features such as the developer exception page, OpenAPI UI or detailed errors only where appropriate. Never rely on Development-only behaviour for security: production is what matters.",
      "### Lifetime",
      "The host listens for shutdown signals (Ctrl+C, SIGTERM from Docker or Kubernetes), stops accepting new requests, lets in-flight requests and hosted services finish within `ShutdownTimeout`, and disposes singletons. The same host model, via `Host.CreateApplicationBuilder`, runs worker services and console apps, so configuration, logging and DI work identically everywhere."
    ],
    examples: [
      c`
var builder = WebApplication.CreateBuilder(args);

// Already set up by CreateBuilder:
//  - configuration: appsettings.json, appsettings.{Environment}.json, user secrets (Development),
//    environment variables, command-line arguments (later sources win)
//  - logging: console + debug providers, levels from the "Logging" section
//  - DI: builder.Services
//  - Kestrel, configured from the "Kestrel" section and ASPNETCORE_URLS
Console.WriteLine(builder.Environment.EnvironmentName);              // Development
Console.WriteLine(builder.Configuration.GetConnectionString("Shop"));
`,
      c`
var builder = WebApplication.CreateBuilder(args);
builder.Services.AddDbContext<ShopDb>(o =>
    o.UseNpgsql(builder.Configuration.GetConnectionString("Shop")));
builder.Services.AddScoped<OrderService>();

var app = builder.Build();      // the container is built and locked here

// builder.Services.AddScoped<InvoiceService>();
// InvalidOperationException: The service collection cannot be modified because it is read-only.
`,
      c`
var app = builder.Build();

app.UseExceptionHandler();     // 1. outermost, so it catches failures from everything below
app.UseHttpsRedirection();     // 2.
app.UseStaticFiles();          // 3. serves /css/site.css and stops there
app.UseAuthentication();       // 4. who is calling?
app.UseAuthorization();        // 5. are they allowed? (needs 4 to have run)
app.MapOrderEndpoints();       // 6. the endpoints themselves

app.Run();
// Swap lines 4 and 5 and every protected endpoint sees an anonymous user.
`,
      c`
var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();                       // API description only on developer machines
}                                           // (the developer exception page is on automatically)
else
{
    app.UseExceptionHandler();
    app.UseHsts();
}

// ASPNETCORE_ENVIRONMENT=Staging  ->  appsettings.Staging.json is layered over appsettings.json
if (app.Environment.IsStaging())
    app.UseMiddleware<StagingBasicAuthMiddleware>();
`,
      c`
// Program.cs of a worker service (dotnet new worker): same config, logging and DI, no HTTP
var builder = Host.CreateApplicationBuilder(args);

builder.Services.AddDbContext<ShopDb>(o =>
    o.UseNpgsql(builder.Configuration.GetConnectionString("Shop")));
builder.Services.AddHostedService<OutboxPublisher>();
builder.Services.AddHostedService<NightlyReportWorker>();

using IHost host = builder.Build();
await host.RunAsync();   // runs until SIGTERM or Ctrl+C, then stops the hosted services gracefully
`
    ]
  },

  'dependency-injection': {
    details: [
      "Dependency injection (DI) means a class receives the objects it depends on, usually through its constructor, instead of creating them itself. ASP.NET Core has a built-in container: you register services on `builder.Services`, and the framework constructs controllers, endpoint handlers, middleware and hosted services, resolving their dependencies recursively.",
      "### Why it matters",
      "Classes that receive their dependencies are loosely coupled and easy to test: a unit test passes a fake `IPaymentGateway` instead of calling Stripe. Configuration of concrete types lives in one place, so swapping SQL Server for PostgreSQL or adding a caching decorator changes registrations, not business code. The container also manages lifetimes and disposal, so you do not track who must dispose what.",
      "### Lifetimes",
      "**Transient** services are created every time they are requested; use them for lightweight, stateless services. **Scoped** services are created once per scope; in ASP.NET Core each HTTP request is a scope, so a scoped `DbContext` is shared by everything in one request and disposed at its end. **Singleton** services are created once and shared by every request and thread, so they must be thread-safe and must not hold per-request state. A service must never depend on something with a shorter lifetime than its own.",
      "### Beyond the basics",
      "Keyed services (.NET 8) register several implementations of one interface under different keys. Open generic registrations map `IRepository<T>` to `EfRepository<T>` for every `T`. Factories (`AddScoped(sp => ...)`) handle construction logic. Libraries such as Scrutor add assembly scanning and decoration. Avoid the service locator anti-pattern of pulling services from `IServiceProvider` in business code; it hides dependencies and makes classes hard to test."
    ],
    examples: [
      c`
builder.Services.AddTransient<IPasswordHasher, Argon2PasswordHasher>();   // stateless: new each time

builder.Services.AddDbContext<ShopDb>(o => o.UseNpgsql(connectionString));  // scoped: one per request
builder.Services.AddScoped<ICurrentUser, HttpCurrentUser>();                // depends on the request

builder.Services.AddSingleton<IExchangeRateCache, ExchangeRateCache>();     // shared and thread-safe
builder.Services.AddSingleton(TimeProvider.System);
`,
      c`
builder.Services.AddDbContext<ShopDb>(o => o.UseNpgsql(connectionString));   // scoped
builder.Services.AddSingleton<PriceCache>();                                 // singleton...

public sealed class PriceCache(ShopDb db)        // ...holding a scoped DbContext forever
{
    public Task<decimal> GetAsync(string sku) =>
        db.Prices.Where(p => p.Sku == sku).Select(p => p.Amount).SingleAsync();
}
// In Development, scope validation fails when the app starts:
// InvalidOperationException: Cannot consume scoped service 'ShopDb' from singleton 'PriceCache'.
`,
      c`
public sealed class PriceCache(IServiceScopeFactory scopes)
{
    private readonly ConcurrentDictionary<string, decimal> _prices = new();

    public decimal? Get(string sku) => _prices.TryGetValue(sku, out var p) ? p : null;

    public async Task RefreshAsync(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();             // a short-lived scope
        var db = scope.ServiceProvider.GetRequiredService<ShopDb>();   // a fresh DbContext

        foreach (var price in await db.Prices.AsNoTracking().ToListAsync(ct))
            _prices[price.Sku] = price.Amount;
    }                                                                  // DbContext disposed here
}
`,
      c`
builder.Services.AddKeyedSingleton<INotifier, SmsNotifier>("sms");
builder.Services.AddKeyedSingleton<INotifier, EmailNotifier>("email");

app.MapPost("/orders/{id:int}/notify",
    async (int id, [FromKeyedServices("sms")] INotifier sms, CancellationToken ct) =>
    {
        await sms.SendAsync(id, "Your order is out for delivery", ct);
        return Results.NoContent();
    });

// Constructor injection works the same way
public sealed class InvoiceMailer([FromKeyedServices("email")] INotifier email) { }
`,
      c`
builder.Services.AddScoped(typeof(IRepository<>), typeof(EfRepository<>));

public interface IRepository<T> where T : class
{
    Task<T?> FindAsync(object id, CancellationToken ct);
    void Add(T entity);
}

public sealed class EfRepository<T>(ShopDb db) : IRepository<T> where T : class
{
    public async Task<T?> FindAsync(object id, CancellationToken ct) =>
        await db.Set<T>().FindAsync([id], ct);

    public void Add(T entity) => db.Set<T>().Add(entity);
}

// IRepository<Order>, IRepository<Customer> and so on now all resolve automatically
public sealed class CheckoutService(IRepository<Order> orders, IRepository<Customer> customers) { }
`
    ]
  },

  'configuration': {
    details: [
      "Configuration in .NET is a set of key-value pairs merged from several **providers**. The default web host reads, in order: `appsettings.json`, `appsettings.{Environment}.json`, user secrets (Development only), environment variables and command-line arguments. Later providers override earlier ones, so a value in an environment variable beats the same key in a JSON file.",
      "### Keys and sections",
      "Keys are hierarchical, separated by a colon: `Payments:Stripe:WebhookTolerance`. In JSON that is nested objects; in environment variables, where colons are not allowed on every platform, you use a double underscore: `Payments__Stripe__WebhookTolerance`. A **section** is a subtree that can be read or bound as a unit. `GetConnectionString(\"Shop\")` is a shortcut for the `ConnectionStrings:Shop` key.",
      "### Reading values",
      "You can read individual values with the indexer or `GetValue<T>`, but most code should bind a section to a strongly typed class through the options pattern. Binding converts strings to numbers, `TimeSpan`, enums, arrays and nested objects, and keeps magic strings out of business code. The configuration binder can also run as a source generator for trimming and AOT.",
      "### Secrets and external stores",
      "Secrets (connection strings with passwords, API keys, signing keys) must never be committed to source control. Locally, `dotnet user-secrets` stores them in your user profile. In production, inject them as environment variables from the platform's secret store, or add a configuration provider such as Azure Key Vault or AWS Secrets Manager. Azure App Configuration and similar services centralise non-secret settings and feature flags across services and can refresh values at run time."
    ],
    examples: [
      { lang: 'sh', src: c`
# appsettings.json contains: { "Payments": { "Stripe": { "WebhookTolerance": "00:05:00" } } }

# In a container, override it with a double underscore per level
export Payments__Stripe__WebhookTolerance="00:02:00"
export ConnectionStrings__Shop="Host=db;Database=shop;Username=app;Password=change-me"

# Command-line arguments override both
dotnet Shop.Api.dll --Payments:Stripe:WebhookTolerance=00:01:00
` },
      c`
string? connectionString = builder.Configuration.GetConnectionString("Shop");
string? publishableKey = builder.Configuration["Payments:Stripe:PublishableKey"];
int maxItems = builder.Configuration.GetValue("Checkout:MaxItems", defaultValue: 50);

// Better: bind a whole section to a typed class
var stripe = builder.Configuration.GetSection("Payments:Stripe").Get<StripeSettings>()!;
Console.WriteLine(stripe.WebhookTolerance.TotalMinutes);    // 5

public sealed class StripeSettings
{
    public string PublishableKey { get; set; } = "";
    public TimeSpan WebhookTolerance { get; set; }
}
`,
      { lang: 'sh', src: c`
# Local development: stored in your user profile, never in the repository
dotnet user-secrets init --project src/Shop.Api
dotnet user-secrets set "Payments:Stripe:SecretKey" "sk_test_51..." --project src/Shop.Api
dotnet user-secrets list --project src/Shop.Api

# Production: inject from the platform's secret store, for example
#   Kubernetes Secret  -> environment variable Payments__Stripe__SecretKey
#   Azure Key Vault    -> configuration provider (see the next example)
` },
      c`
using Azure.Identity;

// Key Vault: a secret named "Payments--Stripe--SecretKey" becomes "Payments:Stripe:SecretKey"
builder.Configuration.AddAzureKeyVault(
    new Uri($"https://{builder.Configuration["KeyVaultName"]}.vault.azure.net/"),
    new DefaultAzureCredential());

// App Configuration: central settings shared by several services, refreshed at run time
builder.Configuration.AddAzureAppConfiguration(o => o
    .Connect(new Uri(builder.Configuration["AppConfig:Endpoint"]!), new DefaultAzureCredential())
    .Select("Shop:*")
    .ConfigureRefresh(r => r.Register("Shop:Sentinel", refreshAll: true)));
`
    ]
  },

  'options-pattern': {
    details: [
      "The options pattern binds a configuration section to a plain class and injects it through DI. Instead of sprinkling `configuration[\"Smtp:Host\"]` strings across the codebase, services depend on `IOptions<SmtpOptions>` and read typed, validated properties. Each class represents one coherent group of settings, which also documents what the feature can be configured with.",
      "### Three ways to consume options",
      "`IOptions<T>` is a singleton: the value is computed once and never changes, which is right for most settings. `IOptionsSnapshot<T>` is scoped: it is recomputed per request, so changes to reloadable sources (such as `appsettings.json` with reload-on-change) appear on the next request; it cannot be injected into singletons. `IOptionsMonitor<T>` is a singleton that always returns the current value via `CurrentValue` and raises `OnChange` notifications, which suits long-lived services that must react to configuration changes.",
      "### Validate early",
      "Bad configuration should stop the app at startup, not cause a failure the first time a customer checks out at 2 a.m. `ValidateDataAnnotations()` applies attributes like `[Required]` and `[Range]`, `Validate(o => ...)` adds inline rules, and `IValidateOptions<T>` handles complex cross-property checks. `ValidateOnStart()` runs validation when the host starts instead of on first use. The `[OptionsValidator]` source generator produces reflection-free validators that work with Native AOT.",
      "### Named options and post-configuration",
      "Named options let one options type have several configurations, such as one `CarrierOptions` per shipping carrier, retrieved with `IOptionsMonitor<T>.Get(name)`. `PostConfigure` runs after all configuration and is useful for computing derived values or applying defaults that depend on other settings."
    ],
    examples: [
      c`
builder.Services.Configure<CheckoutOptions>(builder.Configuration.GetSection("Checkout"));

// Singleton: read once, never changes
public sealed class ShippingCalculator(IOptions<CheckoutOptions> options)
{
    public decimal FreeFrom => options.Value.FreeShippingThreshold;
}

// Scoped: recomputed per request, so edits to appsettings.json apply on the next request
public sealed class CartService(IOptionsSnapshot<CheckoutOptions> options) { }

// Singleton with change notifications
public sealed class LowStockAlerter : IDisposable
{
    private readonly IDisposable? _subscription;
    private int _threshold;

    public LowStockAlerter(IOptionsMonitor<CheckoutOptions> options)
    {
        _threshold = options.CurrentValue.LowStockThreshold;
        _subscription = options.OnChange(o => _threshold = o.LowStockThreshold);
    }

    public void Dispose() => _subscription?.Dispose();
}
`,
      c`
builder.Services.AddOptions<SmtpOptions>()
    .BindConfiguration("Smtp")
    .ValidateDataAnnotations()
    .ValidateOnStart();                  // fail at startup, not when the first email is sent

public sealed class SmtpOptions
{
    [Required] public string Host { get; set; } = "";
    [Range(1, 65535)] public int Port { get; set; } = 587;
    [Required, EmailAddress] public string From { get; set; } = "";
}
// With Smtp:Host missing, the app refuses to start:
// OptionsValidationException: DataAnnotation validation failed for 'SmtpOptions' members:
// 'Host' with the error: 'The Host field is required.'.
`,
      c`
builder.Services.AddSingleton<IValidateOptions<RetryOptions>, RetryOptionsValidator>();
builder.Services.AddSingleton<IValidateOptions<SmtpOptions>, SmtpOptionsValidator>();

// A cross-property rule that attributes cannot express
public sealed class RetryOptionsValidator : IValidateOptions<RetryOptions>
{
    public ValidateOptionsResult Validate(string? name, RetryOptions o) =>
        o.MaxDelay < o.BaseDelay
            ? ValidateOptionsResult.Fail("Retry:MaxDelay must be at least Retry:BaseDelay")
            : ValidateOptionsResult.Success;
}

// Source-generated validator for the data annotations: no reflection, AOT-friendly
[OptionsValidator]
public partial class SmtpOptionsValidator : IValidateOptions<SmtpOptions> { }
`,
      c`
// One options type, one configuration per carrier
builder.Services.Configure<CarrierOptions>("dhl", builder.Configuration.GetSection("Carriers:Dhl"));
builder.Services.Configure<CarrierOptions>("ups", builder.Configuration.GetSection("Carriers:Ups"));

public sealed class CarrierClientFactory(IOptionsMonitor<CarrierOptions> options)
{
    public CarrierClient Create(string carrier)
    {
        CarrierOptions o = options.Get(carrier);          // "dhl" or "ups"
        return new CarrierClient(new Uri(o.BaseUrl), o.ApiKey);
    }
}
`
    ]
  },

  'logging': {
    details: [
      "`Microsoft.Extensions.Logging` is the logging abstraction used by the whole .NET ecosystem. Your code writes to `ILogger<T>`, and **providers** decide where entries go: the console, Debug output, OpenTelemetry, Application Insights, Seq or Serilog's many sinks. Swapping or adding a destination is a configuration change, not a code change.",
      "### Structured logging",
      "A log message template such as `\"Order {OrderId} placed for {Total}\"` keeps the named values as separate fields alongside the rendered text. Log stores can then filter and aggregate: all entries for one order, the 95th percentile of totals, errors per customer. String interpolation destroys that structure and builds the string even when the level is disabled, which is why analyzers warn about it (CA2254).",
      "### Levels and categories",
      "Each logger has a **category**, normally the full name of the class (`Shop.Payments.StripeGateway`). Configuration sets minimum levels per category prefix: Information by default, Warning for noisy framework namespaces, Debug for the component you are investigating. Levels from most to least verbose are Trace, Debug, Information, Warning, Error and Critical. Log expected business events at Information, recoverable problems at Warning, and failures that need attention at Error.",
      "### Context and performance",
      "Pass exceptions as the first argument so their type and stack trace are recorded properly. Use scopes (`BeginScope`) or OpenTelemetry trace context to attach correlation data, such as the order id or trace id, to every entry in a unit of work. On hot paths, the `[LoggerMessage]` source generator produces strongly typed methods that check the level first and avoid boxing and allocation. Never log secrets, full card numbers or other sensitive personal data."
    ],
    examples: [
      c`
// Good: OrderId, Total and Currency are stored as separate, queryable fields
logger.LogInformation("Order {OrderId} placed for {Total} {Currency}",
    order.Id, order.Total, order.Currency);

// Bad: one opaque string, and it is built even when Information is disabled
logger.LogInformation($"Order {order.Id} placed for {order.Total} {order.Currency}");
// warning CA2254: The logging message template should not vary between calls
`,
      { name: 'appsettings.json', lang: 'json', src: c`
{
  "Logging": {
    "LogLevel": {
      "Default": "Information",
      "Microsoft.AspNetCore": "Warning",
      "Microsoft.EntityFrameworkCore.Database.Command": "Warning",
      "Shop.Payments": "Debug"
    }
  }
}
` },
      c`
try
{
    await gateway.ChargeAsync(order.Total, order.CardToken, ct);
}
catch (PaymentDeclinedException ex)
{
    // Exception first: its type, message and stack trace go into structured fields
    logger.LogWarning(ex, "Payment declined for order {OrderId}: {Reason}", order.Id, ex.Reason);
    return Results.UnprocessableEntity();
}
`,
      c`
using (logger.BeginScope(new Dictionary<string, object>
{
    ["OrderId"] = order.Id,
    ["CustomerId"] = order.CustomerId
}))
{
    logger.LogInformation("Reserving stock");       // carries OrderId and CustomerId
    await inventory.ReserveAsync(order, ct);

    logger.LogInformation("Charging card");         // so does this one
    await payments.ChargeAsync(order, ct);
}
// Console output needs: "Logging:Console:FormatterOptions:IncludeScopes": true
`,
      c`
logger.OrderPlaced(order.Id, order.Lines.Count, order.Total);   // no boxing, level checked first

public static partial class CheckoutLog
{
    [LoggerMessage(EventId = 2001, Level = LogLevel.Information,
        Message = "Order {OrderId} placed with {LineCount} lines, total {Total}")]
    public static partial void OrderPlaced(this ILogger logger, int orderId, int lineCount, decimal total);
}
`
    ]
  },

  'middleware': {
    details: [
      "An ASP.NET Core app processes each HTTP request through a **pipeline** of middleware components. Each component receives the `HttpContext`, can inspect or modify the request, decide to handle it completely (short-circuit), or call the next component and then act on the response on the way back. Logging, exception handling, HTTPS redirection, static files, CORS, authentication, authorization, rate limiting and endpoint execution are all middleware.",
      "### Order is behaviour",
      "Middleware runs in the order it is added on the way in and in reverse order on the way out. That makes order significant: the exception handler must come first so it can catch failures from everything after it; static files should come before authentication so public assets are served cheaply; authentication must run before authorization; CORS needs to run before anything that might reject a preflight request. Most pipeline bugs are ordering bugs.",
      "### Three ways to add middleware",
      "`app.Use(...)` adds inline middleware that receives `next` and may call it. `app.Run(...)` adds terminal middleware that never calls `next`. `app.Map(\"/path\", ...)` and `MapWhen` branch the pipeline so a subset of requests flows through a different set of components. For anything reusable, write a class with a constructor that takes `RequestDelegate next` and an `InvokeAsync(HttpContext)` method, and register it with `UseMiddleware<T>()`.",
      "### Lifetimes in middleware",
      "Convention-based middleware classes are created once, at startup, so they behave like singletons. Inject singleton services through the constructor and scoped services (such as `DbContext`) as extra parameters of `InvokeAsync`, which is resolved per request. Middleware is the Chain of Responsibility pattern applied to HTTP: each link decides whether to handle the request or pass it on."
    ],
    examples: [
      c`
app.UseExceptionHandler();     // must wrap everything to catch it
app.UseHsts();
app.UseHttpsRedirection();
app.UseStaticFiles();          // public files return here, skipping auth and endpoints
app.UseRouting();              // selects the endpoint (implicit in WebApplication, explicit here)
app.UseCors("storefront");     // reads the endpoint's CORS metadata
app.UseAuthentication();       // who is calling?
app.UseAuthorization();        // needs the user AND the endpoint's [Authorize] metadata
app.UseRateLimiter();
app.MapControllers();
`,
      c`
// Use: work before and after the rest of the pipeline
app.Use(async (context, next) =>
{
    long started = Stopwatch.GetTimestamp();
    context.Response.OnStarting(() =>
    {
        var ms = Stopwatch.GetElapsedTime(started).TotalMilliseconds;
        context.Response.Headers["Server-Timing"] = $"app;dur={ms:F1}";
        return Task.CompletedTask;
    });
    await next(context);
});

// Map: a separate branch for one path prefix; Run: terminal, never calls next
app.Map("/legacy", legacy => legacy.Run(async ctx =>
{
    ctx.Response.StatusCode = StatusCodes.Status410Gone;
    await ctx.Response.WriteAsync("The legacy API was retired on 30 June 2026.");
}));
`,
      c`
// Constructor: singleton dependencies. InvokeAsync parameters: scoped, resolved per request.
public sealed class TenantMiddleware(RequestDelegate next, ILogger<TenantMiddleware> logger)
{
    public async Task InvokeAsync(HttpContext context, ITenantStore tenants, TenantContext current)
    {
        var host = context.Request.Host.Host;                          // acme.shop.example
        var tenant = await tenants.FindByHostAsync(host, context.RequestAborted);
        if (tenant is null)
        {
            context.Response.StatusCode = StatusCodes.Status404NotFound;
            return;                                                    // short-circuit
        }

        current.Set(tenant);
        using (logger.BeginScope(new Dictionary<string, object> { ["Tenant"] = tenant.Id }))
            await next(context);
    }
}

app.UseMiddleware<TenantMiddleware>();
`,
      c`
var officeNetwork = System.Net.IPNetwork.Parse("10.20.0.0/16");

// Each link decides: handle the request and stop, or pass it along
app.Use(async (ctx, next) =>
{
    bool isAdmin = ctx.Request.Path.StartsWithSegments("/admin");
    var caller = ctx.Connection.RemoteIpAddress;

    if (isAdmin && (caller is null || !officeNetwork.Contains(caller)))
    {
        ctx.Response.StatusCode = StatusCodes.Status403Forbidden;   // handled: the chain ends
        return;
    }
    await next(ctx);                                                // passed to the next link
});
`
    ]
  },

  'minimal-apis': {
    details: [
      "Minimal APIs map HTTP routes directly to handler delegates: `app.MapGet(\"/orders/{id}\", handler)`. The handler's parameters are bound automatically from the route, query string, headers, body and DI container, and its return value is serialised to the response. There are no controller classes, attributes or conventions to learn, which makes small services and focused feature endpoints very concise.",
      "### Results and metadata",
      "Handlers can return plain objects (serialised as JSON with 200 OK), `IResult` values from `Results` or `TypedResults`, or a union like `Results<Ok<OrderDto>, NotFound>`. The typed forms are checked by the compiler and describe every possible response to OpenAPI automatically. Fluent methods add metadata to endpoints: `.RequireAuthorization()`, `.WithName()`, `.WithTags()`, `.CacheOutput()`, `.RequireRateLimiting()`, `.AddEndpointFilter()`.",
      "### Organising a real API",
      "`MapGroup` creates a route prefix with shared metadata, so an `/api/orders` group can require authentication, add a tag and an endpoint filter once for all its endpoints. Keep `Program.cs` small by putting each feature's endpoints in an extension method (`app.MapOrderEndpoints()`) next to the feature's code, and use static methods or small classes for handlers so they can be unit-tested.",
      "### Validation, performance and AOT",
      ".NET 10 adds built-in validation for Minimal APIs: after `AddValidation()`, data annotations on parameters and request types are checked and invalid requests get a `ValidationProblem` response. Minimal APIs use the Request Delegate Generator to produce binding code at compile time, which makes them fast and compatible with Native AOT, and they are the default in the `webapi` template. Controllers remain fully supported for teams that prefer them."
    ],
    examples: [
      c`
var orders = app.MapGroup("/api/orders")
    .RequireAuthorization()                       // applies to every endpoint below
    .WithTags("Orders")
    .AddEndpointFilter<RequestAuditFilter>();

orders.MapGet("/", ListOrders);
orders.MapGet("/{id:int}", GetOrder).WithName("GetOrder");
orders.MapPost("/", CreateOrder);
orders.MapPost("/{id:int}/cancel", CancelOrder).RequireAuthorization("CanCancelOrders");
`,
      c`
static async Task<Results<Ok<OrderDto>, NotFound>> GetOrder(int id, ShopDb db, CancellationToken ct)
{
    var order = await db.Orders.AsNoTracking().FirstOrDefaultAsync(o => o.Id == id, ct);
    return order is null
        ? TypedResults.NotFound()
        : TypedResults.Ok(OrderDto.From(order));
}
// OpenAPI documents both 200 (with the OrderDto schema) and 404 automatically,
// and returning any other result type is a compile error.
`,
      c`
builder.Services.AddValidation();           // .NET 10

app.MapPost("/api/customers", (CreateCustomer request) =>
    TypedResults.Created($"/api/customers/{Guid.CreateVersion7()}", request));

public sealed record CreateCustomer(
    [property: Required, EmailAddress] string Email,
    [property: Required, StringLength(100)] string Name,
    [property: Range(18, 120)] int Age);

// POST { "email": "nope", "name": "", "age": 12 }
// 400 Bad Request with ValidationProblemDetails:
// { "errors": { "Email": ["The Email field is not a valid e-mail address."], ... } }
`,
      c`
// Program.cs stays short:
//   app.MapOrderEndpoints();
//   app.MapCatalogEndpoints();

// Features/Orders/OrderEndpoints.cs
public static class OrderEndpoints
{
    public static IEndpointRouteBuilder MapOrderEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/orders").WithTags("Orders").RequireAuthorization();
        group.MapGet("/{id:int}", GetOrder).WithName("GetOrder");
        group.MapPost("/", CreateOrder);
        return app;
    }

    private static async Task<Results<Ok<OrderDto>, NotFound>> GetOrder(
        int id, OrderService orders, CancellationToken ct) =>
        await orders.FindAsync(id, ct) is { } dto ? TypedResults.Ok(dto) : TypedResults.NotFound();

    private static async Task<Created<OrderDto>> CreateOrder(
        CreateOrderRequest request, OrderService orders, CancellationToken ct)
    {
        var dto = await orders.CreateAsync(request, ct);
        return TypedResults.Created($"/api/orders/{dto.Id}", dto);
    }
}
`,
      { lang: 'sh', src: c`
# A Minimal API template preconfigured for Native AOT
dotnet new webapiaot -n Shop.Prices
cd Shop.Prices
dotnet publish -c Release

# The template uses CreateSlimBuilder and a source-generated JsonSerializerContext.
# The output is a single native executable that starts in milliseconds.
` }
    ]
  },

  'controllers': {
    details: [
      "Controllers are the MVC way to build APIs: classes derived from `ControllerBase` whose public methods (actions) handle requests. Attributes describe routing (`[Route]`, `[HttpGet]`), binding sources and response types, and the `[ApiController]` attribute switches on API-friendly behaviour such as automatic 400 responses for invalid models and binding inference.",
      "### Model binding",
      "Before an action runs, model binding creates its parameters from the request. Simple types come from the route and query string by default; complex types come from the JSON body; attributes such as `[FromQuery]`, `[FromRoute]`, `[FromHeader]`, `[FromForm]` and `[FromServices]` make the source explicit. After binding, validation runs data annotations (or a library such as FluentValidation), and with `[ApiController]` an invalid model short-circuits with a `ValidationProblemDetails` response.",
      "### Returning results",
      "Actions return `ActionResult<T>` so they can return either the data (implicitly 200 OK) or a status result such as `NotFound()`, `Conflict()` or `CreatedAtAction(...)`. `[ProducesResponseType]` attributes document the possible responses for OpenAPI. Keep actions thin: translate HTTP into a call to an application service and the result back into HTTP, and keep business rules out of controllers.",
      "### Filters and conventions",
      "The MVC pipeline adds features Minimal APIs handle differently: filters (authorization, resource, action, exception, result) run around actions; application model conventions can change routes, names or metadata across every controller; and areas group large applications. Controllers fit large APIs with many cross-cutting rules and teams used to MVC. Both styles can coexist in one app."
    ],
    examples: [
      c`
[ApiController]
[Route("api/[controller]")]                    // [controller] -> "orders"
public sealed class OrdersController(OrderService orders) : ControllerBase
{
    [HttpGet("{id:int}")]                      // GET api/orders/42
    public async Task<ActionResult<OrderDto>> Get(int id, CancellationToken ct)
    {
        var order = await orders.FindAsync(id, ct);
        if (order is null) return NotFound();
        return order;
    }

    [HttpGet]                                  // GET api/orders?status=Paid&page=2
    public Task<IReadOnlyList<OrderDto>> List(OrderStatus? status, int page = 1) =>
        orders.ListAsync(status, page);
}
`,
      c`
[HttpPost("{orderId:int}/refunds")]
public async Task<IActionResult> Refund(
    [FromRoute] int orderId,                                    // api/orders/42/refunds
    [FromBody] RefundRequest request,                           // JSON body
    [FromQuery] bool notifyCustomer,                            // ?notifyCustomer=true
    [FromHeader(Name = "Idempotency-Key")] string idempotencyKey,
    [FromServices] RefundService refunds,
    CancellationToken ct)
{
    var refund = await refunds.IssueAsync(orderId, request.Amount, idempotencyKey, notifyCustomer, ct);
    return CreatedAtAction(nameof(GetRefund), new { orderId, refundId = refund.Id }, refund);
}
`,
      c`
[HttpGet("{id:int}")]
[ProducesResponseType<OrderDto>(StatusCodes.Status200OK)]
[ProducesResponseType(StatusCodes.Status404NotFound)]
public async Task<ActionResult<OrderDto>> Get(int id, CancellationToken ct)
{
    OrderDto? order = await orders.FindAsync(id, ct);
    if (order is null) return NotFound();      // a status result...
    return order;                              // ...or the value itself, sent as 200 OK
}
`,
      c`
public sealed class CreateProductRequest
{
    [Required, StringLength(80, MinimumLength = 3)]
    public string Name { get; init; } = "";

    [Range(0.01, 10_000)]
    public decimal Price { get; init; }

    [RegularExpression("^[A-Z0-9-]{3,20}$", ErrorMessage = "SKU may contain A-Z, 0-9 and dashes")]
    public string Sku { get; init; } = "";
}

// With [ApiController], an invalid body never reaches the action:
// 400 { "title": "One or more validation errors occurred.",
//       "errors": { "Price": ["The field Price must be between 0.01 and 10000."] } }
`,
      c`
// Controllers: filters and conventions applied across a large API in one place
builder.Services.AddControllers(o =>
{
    o.Filters.Add<AuditActionFilter>();                                    // every action
    o.Conventions.Add(new RouteTokenTransformerConvention(new KebabCase()));   // OrderLines -> order-lines
});

public sealed class KebabCase : IOutboundParameterTransformer
{
    public string? TransformOutbound(object? value) =>
        value is null ? null : Regex.Replace(value.ToString()!, "([a-z])([A-Z])", "$1-$2").ToLowerInvariant();
}

// Minimal APIs: the same idea, scoped to a group
// app.MapGroup("/api/order-lines").AddEndpointFilter<AuditEndpointFilter>();
`
    ]
  },

  'routing': {
    details: [
      "Routing matches an incoming request's path and method to an **endpoint**: a request delegate plus metadata. Minimal API `Map...` calls, controllers, Razor Pages, gRPC services, SignalR hubs and health checks all register endpoints in one shared route table, so they participate in the same matching and the same middleware.",
      "### Route templates",
      "A template is a pattern of literal segments and parameters: `/orders/{id}`. Parameters can be optional (`{page?}`), have defaults (`{lang=en}`), and capture the rest of the path (`{*path}`). Constraints such as `{id:int}`, `{id:guid}`, `{code:length(3)}` or `{slug:regex(...)}` restrict what a segment may contain. When several templates could match, the router prefers the most specific one, and constraints help it choose.",
      "### Constraints are for matching, not validation",
      "If a constraint fails, the route simply does not match, and the client gets a 404 with no explanation. That is right when constraints disambiguate (`/orders/{id:int}` versus `/orders/{number}`), but wrong for validating business input: a negative id should produce a 400 that explains the problem. Validate inside the handler or with validation filters.",
      "### Endpoint metadata and URL generation",
      "Because routing selects the endpoint early (`UseRouting`, implicit in `WebApplication`), middleware that runs afterwards can read the endpoint's metadata: authorization policies, CORS policies, rate-limit policies, output-cache policies, your own markers. Named endpoints let you generate URLs with `LinkGenerator` or `CreatedAtRoute`, so changing a template never breaks links built by string concatenation."
    ],
    examples: [
      c`
app.MapGet("/orders/{id:guid}", (Guid id) => Results.Ok(id));            // /orders/0193f2a4-7c1e-...
app.MapGet("/products/{page:int?}", (int? page) => Results.Ok(page ?? 1)); // /products and /products/3
app.MapGet("/{lang=en}/help/{topic}", (string lang, string topic) =>       // /help/returns -> lang "en"
    Results.Ok($"{lang}:{topic}"));
app.MapGet("/files/{*path}", (string path) => Results.Ok(path));            // /files/invoices/2026/INV-1.pdf
`,
      c`
// Constraints decide WHICH route matches when templates would otherwise overlap
app.MapGet("/orders/{id:int}", (int id) => $"order #{id}");                       // /orders/42
app.MapGet("/orders/{number:regex(^ORD-\\d{{8}}$)}", (string number) => number);   // /orders/ORD-00001042

// Not for validation: with {id:int:min(1)}, /customers/0 would just be a silent 404.
// Validate in the handler and explain the problem instead:
app.MapGet("/customers/{id:int}", (int id) =>
    id < 1 ? Results.BadRequest("Customer id must be a positive number") : Results.Ok(id));
`,
      c`
app.MapGet("/orders/{id:int}", GetOrder).WithName("GetOrder");

app.MapPost("/orders", async (CreateOrderRequest request, OrderService orders,
    LinkGenerator links, HttpContext http, CancellationToken ct) =>
{
    var order = await orders.CreateAsync(request, ct);
    string? url = links.GetUriByName(http, "GetOrder", new { id = order.Id });
    return Results.Created(url, order);              // Location: https://shop.example/orders/1042
});

// Even shorter: TypedResults.CreatedAtRoute(order, "GetOrder", new { id = order.Id })
`,
      c`
app.UseRouting();
app.Use(async (ctx, next) =>
{
    // After UseRouting, the selected endpoint and its metadata are available
    var endpoint = ctx.GetEndpoint();
    bool isPublic = endpoint?.Metadata.GetMetadata<IAllowAnonymous>() is not null;
    if (!isPublic)
        ctx.Response.Headers.CacheControl = "no-store";   // never cache personal responses
    await next(ctx);
});
app.UseAuthorization();      // reads RequireAuthorization / [Authorize] metadata the same way

app.MapGet("/account", () => "your account").RequireAuthorization();
app.MapGet("/status", () => "ok").AllowAnonymous();
`
    ]
  },

  'filters': {
    details: [
      "Filters run code before and after specific stages of endpoint execution, with access to typed information that middleware does not have: the selected action or endpoint, its bound arguments and its result. They are the right place for cross-cutting concerns tied to endpoints, such as validation, auditing, idempotency, response shaping and mapping domain exceptions.",
      "### The MVC filter pipeline",
      "For controllers, filters run in a fixed order. **Authorization** filters run first and can short-circuit. **Resource** filters wrap model binding, which makes them suitable for caching or idempotency replay. **Action** filters see the bound arguments before the action and its result afterwards. **Exception** filters handle exceptions thrown by the action. **Result** filters wrap the execution of the result, for example to add headers. Each type has sync and async interfaces.",
      "### Endpoint filters for Minimal APIs",
      "Minimal APIs use `IEndpointFilter`: a single `InvokeAsync(context, next)` method with access to the endpoint's arguments through `context.Arguments` or `GetArgument<T>(index)`. Filters can be attached to an endpoint or a whole route group, run in the order added, and may return a result directly to short-circuit. They are compiled into the request delegate, so they are cheap.",
      "### Choosing between middleware and filters",
      "Middleware sees every request, including static files and 404s, but only raw HTTP. Filters see only requests that reached a matched endpoint, but understand its parameters and results. Use middleware for concerns that apply to all traffic (correlation ids, security headers, exception handling) and filters for concerns that depend on the specific endpoint. MVC filters can be registered globally, per controller or per action, and can get dependencies from DI through `[ServiceFilter]` or `[TypeFilter]`."
    ],
    examples: [
      c`
// MVC order per request: Authorization -> Resource -> (model binding) -> Action
//   -> (the action runs) -> Exception (only if it threw) -> Result
public sealed class AuditActionFilter(IAuditLog audit) : IAsyncActionFilter
{
    public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        var arguments = context.ActionArguments;          // already bound and validated
        ActionExecutedContext executed = await next();    // runs the action

        if (executed.Exception is null)
            await audit.WriteAsync(
                user: context.HttpContext.User.Identity?.Name,
                action: context.ActionDescriptor.DisplayName,
                arguments: arguments);
    }
}
`,
      c`
public sealed class IdempotencyFilter(IIdempotencyStore store) : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext ctx, EndpointFilterDelegate next)
    {
        string key = ctx.HttpContext.Request.Headers["Idempotency-Key"].ToString();
        if (key.Length == 0)
            return TypedResults.BadRequest("The Idempotency-Key header is required");

        if (await store.TryGetAsync(key) is { } previous)
            return previous;                       // a retry: replay the first response

        object? result = await next(ctx);
        await store.SaveAsync(key, result);
        return result;
    }
}

app.MapPost("/payments", CreatePayment).AddEndpointFilter<IdempotencyFilter>();
`,
      c`
// Middleware: every request (even static files and 404s), raw HTTP only
app.Use(async (ctx, next) =>
{
    ctx.Response.Headers["X-Content-Type-Options"] = "nosniff";
    await next(ctx);
});

// Endpoint filter: only this endpoint, with typed access to its bound arguments
app.MapPut("/products/{id:int}", UpdateProduct).AddEndpointFilter(async (ctx, next) =>
{
    var update = ctx.GetArgument<ProductUpdate>(1);   // 2nd parameter of UpdateProduct
    if (update.Price <= 0)
        return TypedResults.ValidationProblem(new Dictionary<string, string[]>
        {
            ["price"] = ["Price must be greater than zero."]
        });
    return await next(ctx);
});
`,
      c`
builder.Services.AddControllers(o => o.Filters.Add<AuditActionFilter>());   // global
builder.Services.AddScoped<IdempotencyResourceFilter>();

[ApiController, Route("api/payments")]
[ServiceFilter<IdempotencyResourceFilter>]          // resolved from DI: must be registered
public sealed class PaymentsController : ControllerBase
{
    [HttpPost("{id:int}/refund")]
    [TypeFilter<RequireFeatureFilter>(Arguments = ["refunds-v2"])]   // DI + extra arguments
    public IActionResult Refund(int id, RefundRequest request) => Accepted();
}
`
    ]
  },

  'error-handling': {
    details: [
      "Good error handling in an API has two audiences. Clients need a consistent, machine-readable error format with the right status code, so they can show a useful message or retry. Operators need the full details (exception, stack trace, context) in logs and traces. Mixing the two, for example returning stack traces to clients, is both unhelpful and a security risk.",
      "### ProblemDetails",
      "RFC 9457 defines Problem Details, a standard JSON shape for HTTP errors: `type`, `title`, `status`, `detail`, `instance`, plus extension members. `AddProblemDetails()` registers a service that writes this format for exceptions handled by `UseExceptionHandler`, for empty error responses via `UseStatusCodePages`, and for validation failures. In .NET 8 and later it includes a `traceId` by default, so a client error can be matched to server logs.",
      "### Central exception mapping",
      "`IExceptionHandler` implementations (registered with `AddExceptionHandler<T>`) are called in order by the exception handler middleware. Each one can map known exception types to status codes and titles and return `true`, or return `false` to let the next handler, ultimately the default 500 response, deal with it. That keeps try/catch blocks out of endpoints and gives every API the same error behaviour.",
      "### Exceptions versus results",
      "Unexpected failures (a database outage, a bug) should be exceptions handled centrally. Expected outcomes (validation errors, not found, a conflicting state transition, a declined payment) are part of the API contract and are clearer as explicit results: `TypedResults.NotFound()`, `ValidationProblem(...)`, `Conflict(...)`. Returning results also keeps expected failures out of error logs and avoids the cost of exceptions on common paths."
    ],
    examples: [
      c`
builder.Services.AddProblemDetails();

var app = builder.Build();
app.UseExceptionHandler();      // unhandled exceptions -> ProblemDetails (500)
app.UseStatusCodePages();       // empty 4xx/5xx responses -> ProblemDetails

// Before: GET /api/orders/999 returned 404 with an empty body. After:
// { "type": "https://tools.ietf.org/html/rfc9110#section-15.5.5",
//   "title": "Not Found", "status": 404, "traceId": "00-4bf92f35...-01" }
`,
      c`
public sealed class DomainExceptionHandler(IProblemDetailsService problems) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext http, Exception ex, CancellationToken ct)
    {
        (int status, string title) = ex switch
        {
            OrderNotFoundException   => (StatusCodes.Status404NotFound, "Order not found"),
            OutOfStockException      => (StatusCodes.Status409Conflict, "Not enough stock"),
            PaymentDeclinedException => (StatusCodes.Status402PaymentRequired, "Payment declined"),
            _ => (0, "")
        };
        if (status == 0) return false;            // not ours: the default 500 handling applies

        http.Response.StatusCode = status;
        return await problems.TryWriteAsync(new ProblemDetailsContext
        {
            HttpContext = http,
            Exception = ex,
            ProblemDetails = { Status = status, Title = title, Detail = ex.Message }
        });
    }
}

builder.Services.AddExceptionHandler<DomainExceptionHandler>();
`,
      c`
// Bad: the stack trace, file paths and SQL go straight to the client
app.UseExceptionHandler(errorApp => errorApp.Run(async ctx =>
{
    var ex = ctx.Features.Get<IExceptionHandlerFeature>()!.Error;
    await ctx.Response.WriteAsync(ex.ToString());
}));

// Good: log the details (the middleware already does), return a generic message
builder.Services.AddProblemDetails(o => o.CustomizeProblemDetails = c =>
{
    if (c.Exception is not null && !c.HttpContext.RequestServices
            .GetRequiredService<IHostEnvironment>().IsDevelopment())
        c.ProblemDetails.Detail = "An unexpected error occurred. Quote the traceId when contacting support.";
});
`,
      c`
builder.Services.AddProblemDetails(o => o.CustomizeProblemDetails = c =>
{
    // .NET 8+ adds traceId by default; set it explicitly if you customise the shape
    c.ProblemDetails.Extensions["traceId"] = Activity.Current?.Id ?? c.HttpContext.TraceIdentifier;
    c.ProblemDetails.Instance = $"{c.HttpContext.Request.Method} {c.HttpContext.Request.Path}";
});

// The customer's app shows: "Something went wrong (ref 00-4bf92f3577b34da6a3ce929d0e0e4736-...)".
// Support pastes that id into the log search or the APM tool and finds the exact request.
`,
      c`
app.MapPost("/orders/{id:int}/cancel",
    async Task<Results<NoContent, NotFound, Conflict<string>>> (int id, OrderService orders, CancellationToken ct) =>
    {
        CancelOutcome outcome = await orders.CancelAsync(id, ct);   // returns, does not throw
        return outcome switch
        {
            CancelOutcome.Cancelled      => TypedResults.NoContent(),
            CancelOutcome.NotFound       => TypedResults.NotFound(),
            CancelOutcome.AlreadyShipped => TypedResults.Conflict("The order has already shipped."),
            _ => throw new UnreachableException()
        };
    });
`
    ]
  },

  'authentication': {
    details: [
      "**Authentication** establishes who the caller is; **authorization** decides what they may do. In ASP.NET Core, authentication handlers (schemes) turn something in the request, a cookie, a bearer token, a client certificate or an API key, into a `ClaimsPrincipal` on `HttpContext.User`. `UseAuthentication()` runs the default scheme on every request, and authorization later uses the principal's claims.",
      "### Delegate identity to a provider",
      "Building login, password storage, MFA, account recovery and token issuance yourself is a large security surface. Modern apps delegate it to an identity provider that speaks **OpenID Connect** (OIDC) and **OAuth 2.0**: Microsoft Entra ID, Auth0, Okta, Keycloak, or self-hosted Duende IdentityServer and OpenIddict. Server-rendered apps and BFFs use the OIDC handler with a cookie; APIs validate the access tokens that the provider issues.",
      "### JWT bearer tokens",
      "An access token is often a JWT: a signed set of claims (`iss` issuer, `aud` audience, `sub` subject, `exp` expiry, scopes, roles). The JWT bearer handler validates the signature with keys fetched from the provider's metadata endpoint, and checks issuer, audience and lifetime. Set `Authority` and `Audience` and let discovery do the rest. Access tokens should be short-lived (minutes); clients renew them with refresh tokens or the provider session, which limits the damage if a token leaks.",
      "### Browsers and ASP.NET Core Identity",
      "Tokens stored in browser `localStorage` can be stolen by any cross-site scripting bug. The **Backend-for-Frontend** pattern keeps tokens on the server and gives the browser only an HttpOnly, Secure, SameSite cookie; the BFF forwards API calls with the token attached. When you do need local accounts, ASP.NET Core Identity provides user stores, secure password hashing, lockout, 2FA and, since .NET 8, ready-made API endpoints via `MapIdentityApi`."
    ],
    examples: [
      c`
// Admin portal: sign-in delegated to an OpenID Connect provider (Keycloak, Entra ID, Auth0 ...)
builder.Services.AddAuthentication(o =>
{
    o.DefaultScheme = CookieAuthenticationDefaults.AuthenticationScheme;
    o.DefaultChallengeScheme = OpenIdConnectDefaults.AuthenticationScheme;
})
.AddCookie()
.AddOpenIdConnect(o =>
{
    o.Authority = "https://login.shop.example/realms/shop";
    o.ClientId = "admin-portal";
    o.ClientSecret = builder.Configuration["Oidc:ClientSecret"];
    o.ResponseType = "code";            // authorization code flow with PKCE
    o.SaveTokens = true;
    o.Scope.Add("orders:manage");
});
`,
      c`
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(o =>
    {
        o.Authority = "https://login.shop.example/realms/shop";  // discovers issuer and signing keys
        o.Audience = "shop-api";                                  // tokens meant for other APIs fail
        o.TokenValidationParameters.ClockSkew = TimeSpan.FromSeconds(30);   // default is 5 minutes
    });
builder.Services.AddAuthorization();

var app = builder.Build();
app.UseAuthentication();
app.UseAuthorization();

app.MapGet("/api/me", (ClaimsPrincipal user) =>
    new { Subject = user.FindFirstValue("sub"), Name = user.Identity!.Name })
   .RequireAuthorization();
`,
      { name: 'access token payload', lang: 'json', src: c`
// The decoded payload of a typical access token issued for the shop API
{
  "iss": "https://login.shop.example/realms/shop",
  "aud": "shop-api",
  "sub": "c1f4b6a2-8f0e-4d4e-9a77-2b1d3c5e7f90",
  "scope": "orders:read orders:write",
  "iat": 1796695200,
  "exp": 1796695500
}
// exp is 5 minutes after iat: a stolen token is useful only briefly.
// The client renews it with a refresh token (or the provider session) before it expires.
` },
      c`
// Backend-for-Frontend: the browser only ever holds an HttpOnly cookie
builder.Services.AddAuthentication(o =>
{
    o.DefaultScheme = CookieAuthenticationDefaults.AuthenticationScheme;
    o.DefaultChallengeScheme = OpenIdConnectDefaults.AuthenticationScheme;
})
.AddCookie(o =>
{
    o.Cookie.HttpOnly = true;                            // unreadable by JavaScript (XSS)
    o.Cookie.SecurePolicy = CookieSecurePolicy.Always;
    o.Cookie.SameSite = SameSiteMode.Strict;             // not sent on cross-site requests (CSRF)
})
.AddOpenIdConnect(o =>
{
    o.Authority = "https://login.shop.example/realms/shop";
    o.ClientId = "storefront-bff";
    o.ResponseType = "code";
    o.SaveTokens = true;                                 // tokens stay in the server-side session
});

// The SPA calls /api/* on the BFF, which attaches the access token and forwards (YARP)
builder.Services.AddReverseProxy().LoadFromConfig(builder.Configuration.GetSection("ReverseProxy"));
`,
      c`
builder.Services.AddDbContext<AuthDb>(o => o.UseSqlite("Data Source=auth.db"));
builder.Services.AddIdentityApiEndpoints<IdentityUser>()
    .AddEntityFrameworkStores<AuthDb>();
builder.Services.AddAuthorization();

var app = builder.Build();
app.MapGroup("/account").MapIdentityApi<IdentityUser>();
// POST /account/register, /account/login, /account/refresh,
//      /account/forgotPassword, /account/manage/2fa ...
app.Run();

public sealed class AuthDb(DbContextOptions<AuthDb> options) : IdentityDbContext<IdentityUser>(options) { }
`
    ]
  }
});
