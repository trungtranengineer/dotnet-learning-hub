DN.deepDive({
  'test-frameworks': {
    details: [
      "A test framework discovers test methods, runs them, and reports results. In .NET the main choices are **xUnit**, **NUnit**, **MSTest** and the newer **TUnit**. All of them integrate with `dotnet test`, Visual Studio, Rider, VS Code and CI systems, and all support parameterised tests, setup and teardown, parallel execution and filtering.",
      "### How they differ",
      "xUnit creates a new instance of the test class for every test, so state cannot leak between tests; setup goes in the constructor and teardown in `Dispose`. NUnit and MSTest use explicit setup and teardown attributes, and NUnit by default shares one instance per fixture. NUnit has a rich constraint-based assertion model (`Assert.That(x, Is.EqualTo(5))`). MSTest is maintained by Microsoft and has modernised considerably. TUnit uses source generation instead of reflection to discover tests, runs tests in parallel by default and is AOT-friendly.",
      "### The test platform underneath",
      "Historically `dotnet test` ran frameworks through VSTest. The newer **Microsoft.Testing.Platform** (MTP) is a lighter runner where the test project is an executable you can run directly; xUnit v3, MSTest, NUnit and TUnit support it. This mostly matters for CI configuration and performance, not for how you write tests.",
      "### Choosing",
      "The framework matters far less than the habits: clear names, independent and deterministic tests, a sensible test pyramid and fast feedback. Pick the framework your team already knows, or xUnit if you have no preference (it is the most common in open source and in Microsoft's own repositories). Standardise on one per solution so contributors do not have to switch mental models."
    ]
  },

  'unit-testing-xunit': {
    details: [
      "xUnit is the most widely used .NET test framework. A test is a public method marked `[Fact]` (one case) or `[Theory]` (parameterised with `[InlineData]`, `[MemberData]` or `[ClassData]`). xUnit creates a new instance of the test class for each test, which is its main design decision: tests cannot share state through fields by accident.",
      "### Setup, teardown and fixtures",
      "Per-test setup goes in the constructor, and per-test cleanup in `Dispose`, `DisposeAsync`, or `IAsyncLifetime` for asynchronous setup. When setup is expensive, such as loading a large catalog, starting a container or building a web host, share it explicitly: a **class fixture** (`IClassFixture<T>`) is created once per test class, a **collection fixture** once for all classes in a collection. Tests in the same collection do not run in parallel with each other, which is also how you serialise tests that share an external resource.",
      "### Data-driven tests",
      "`[InlineData]` suits simple constants. `[MemberData]` with a `TheoryData<...>` property gives strongly typed, compiler-checked rows and can build complex objects. Each row is reported as a separate test case, so you see exactly which input failed.",
      "### xUnit v3",
      "xUnit v3 (`xunit.v3` packages) builds test projects as executables, supports Microsoft.Testing.Platform, and adds `TestContext.Current`, which exposes the current test, an output helper and a cancellation token that fires on timeouts or when the run is aborted. Async lifetime methods return `ValueTask`. Assertions, attributes and the overall model are the same as v2, so most tests migrate unchanged."
    ],
    examples: [
      c`
public sealed class CheckoutServiceTests : IAsyncLifetime
{
    private readonly FakeTimeProvider _clock = new(new DateTimeOffset(2026, 12, 8, 9, 0, 0, TimeSpan.Zero));
    private readonly InMemoryOrderRepository _orders = new();
    private readonly CheckoutService _sut;

    public CheckoutServiceTests() => _sut = new CheckoutService(_orders, _clock);   // before EACH test

    public ValueTask InitializeAsync() => _orders.SeedAsync(TestCatalog.Products);  // async setup
    public ValueTask DisposeAsync() { _orders.Clear(); return ValueTask.CompletedTask; }   // teardown

    [Fact]
    public async Task Placing_an_order_records_the_current_time()
    {
        var cart = new Cart("cus_1", [new CartLine("BEANS-1KG", 1)]);
        var order = await _sut.PlaceAsync(cart, TestContext.Current.CancellationToken);
        Assert.Equal(_clock.GetUtcNow(), order.PlacedAt);
    }
}
`,
      c`
// Created once for every test in PricingTests, disposed after the last one
public sealed class CatalogFixture : IAsyncLifetime
{
    public ProductCatalog Catalog { get; private set; } = null!;

    public async ValueTask InitializeAsync() =>
        Catalog = await ProductCatalog.LoadAsync("testdata/catalog-5000-products.json");

    public ValueTask DisposeAsync() => ValueTask.CompletedTask;
}

public sealed class PricingTests(CatalogFixture fixture) : IClassFixture<CatalogFixture>
{
    [Fact]
    public void Bulk_discount_starts_at_ten_units() =>
        Assert.Equal(0.10m, new PricingEngine(fixture.Catalog).DiscountFor("BEANS-1KG", quantity: 10));
}

// Shared across several test classes:
[CollectionDefinition("Catalog")]
public sealed class CatalogCollection : ICollectionFixture<CatalogFixture> { }
`,
      c`
public sealed class ShippingRateTests
{
    public static TheoryData<string, decimal, decimal> Rates => new()
    {
        { "NL", 2.5m, 4.95m },      // country, weight in kg, expected rate
        { "NL", 25m, 12.95m },
        { "DE", 2.5m, 7.50m },
        { "US", 2.5m, 19.00m },
    };

    [Theory]
    [MemberData(nameof(Rates))]
    public void Rate_depends_on_country_and_weight(string country, decimal kg, decimal expected) =>
        Assert.Equal(expected, ShippingRates.For(country, kg));
}
// Each row is reported as its own test case, so you see exactly which input failed
`,
      c`
// xunit.v3: the test project is an executable, and each test gets a TestContext
public sealed class ExportTests
{
    [Fact(Timeout = 5_000)]
    public async Task Export_writes_a_header_and_one_line_per_order()
    {
        var ct = TestContext.Current.CancellationToken;   // cancelled on timeout or abort
        var path = Path.Combine(Path.GetTempPath(), $"orders-{Guid.NewGuid():N}.csv");

        await new OrderExporter(TestOrders.Three).WriteCsvAsync(path, ct);

        TestContext.Current.TestOutputHelper?.WriteLine($"Wrote {path}");
        Assert.Equal(4, (await File.ReadAllLinesAsync(path, ct)).Length);
    }
}
// Run with: dotnet test   (or: dotnet run --project tests/Shop.Tests)
`,
      { lang: 'sh', src: c`
dotnet test                                                      # every test project
dotnet test tests/Shop.Tests --filter "FullyQualifiedName~Checkout"
dotnet test --filter "Category=Integration"                      # [Trait("Category", "Integration")]
dotnet test --filter "Category!=Slow&FullyQualifiedName!~E2E"    # exclusions
dotnet test --logger "trx;LogFileName=results.trx" --results-directory TestResults
` }
    ]
  },

  'test-structure': {
    details: [
      "Tests are code that is read far more often than it is written, usually by someone trying to understand why a build just failed. A good test makes the expected behaviour obvious, fails only when that behaviour breaks, and points straight at the cause. Most test suites become a burden not because there are too many tests but because the tests are unclear, brittle or flaky.",
      "### Arrange, act, assert",
      "Structure each test in three parts: arrange the inputs and collaborators, act by calling the behaviour under test once, and assert on the outcome. Name the test after the behaviour and expected result (`Withdraw_more_than_balance_is_rejected`), so the test list reads like a specification. Keep each test focused on one behaviour; several assertions are fine when they describe one outcome.",
      "### Test behaviour, not implementation",
      "Assert on what callers can observe: return values, state changes, persisted data, messages sent to the outside world. Asserting that particular private methods or collaborators were called in a particular order couples tests to the implementation, so every refactoring breaks tests even when behaviour is unchanged, and developers start fearing change. A useful check: could you rewrite the class's internals without touching the test?",
      "### Determinism and the pyramid",
      "A flaky test that fails one run in fifty destroys trust in the whole suite. Remove sources of nondeterminism: inject the clock (`TimeProvider`), seed randomness, avoid shared static state and test ordering, and do not depend on the network. Balance the suite as a pyramid: many fast unit tests for logic, fewer integration tests where the risk is in the wiring (SQL, serialization, authorization, configuration), and a small number of end-to-end tests for critical journeys."
    ],
    examples: [
      c`
public sealed class WalletTests
{
    [Fact]
    public void Withdraw_more_than_balance_is_rejected()
    {
        var wallet = new Wallet(balance: 20m);

        var result = wallet.Withdraw(25m);

        Assert.False(result.Succeeded);
        Assert.Equal(20m, wallet.Balance);
    }

    [Fact]
    public void Withdraw_reduces_the_balance()
    {
        var wallet = new Wallet(balance: 20m);
        wallet.Withdraw(5m);
        Assert.Equal(15m, wallet.Balance);
    }
}
// The test list reads like a specification, and a failing name says what broke.
`,
      c`
[Fact]
public void Coupon_discounts_the_subtotal_but_not_shipping()
{
    var cart = new CartBuilder()
        .WithLine("BEANS-1KG", quantity: 2, unitPrice: 18.90m)
        .WithShipping(4.95m)
        .Build();

    cart.ApplyCoupon(Coupon.Percent("SAVE10", 10));

    // Several asserts, one behaviour: how the discount is calculated
    Assert.Equal(37.80m, cart.Subtotal);
    Assert.Equal(3.78m, cart.Discount);
    Assert.Equal(4.95m, cart.Shipping);
    Assert.Equal(38.97m, cart.Total);
}
`,
      c`
// Brittle: fails if the service starts caching or batching, though behaviour is unchanged
await repository.Received(1).GetByIdAsync(42, Arg.Any<CancellationToken>());
calculator.Received(1).Calculate(Arg.Any<Order>());

// Robust: assert on what the caller can observe
var invoice = await service.CreateInvoiceAsync(orderId: 42, ct);
Assert.Equal(59.90m, invoice.Total);
Assert.Equal("INV-2026-000042", invoice.Number);
`,
      c`
// Flaky sources:
//   coupon.IsValid()        uses DateTime.Now inside: fails after the expiry date passes
//   Guid.NewGuid()          different on every run, so snapshots and sort orders change
//   a static counter        shared between tests: results depend on execution order

// Deterministic: inject the clock and seed the randomness
var clock = new FakeTimeProvider(new DateTimeOffset(2026, 12, 8, 0, 0, 0, TimeSpan.Zero));
var coupon = new Coupon("XMAS26", ExpiresAt: new DateTimeOffset(2026, 12, 26, 0, 0, 0, TimeSpan.Zero));
Assert.True(new CouponValidator(clock).IsValid(coupon));

var codes = new CouponCodeGenerator(new Random(Seed: 1234));   // same codes every run
`,
      { lang: 'text', src: c`
                 /\
                /  \       End-to-end (Playwright): ~10 tests
               / E2E\      checkout in a real browser; slow, catch broken wiring and UI
              /------\
             /        \    Integration (WebApplicationFactory + Testcontainers): ~150 tests
            /  integr. \   EF queries, JSON contracts, auth rules, migrations
           /------------\
          /              \ Unit (xUnit, in memory, milliseconds): ~1,200 tests
         /     unit       \ pricing, discounts, validation, state transitions
        /------------------\
` }
    ]
  },

  'mocking': {
    details: [
      "A **test double** stands in for a real dependency during a test. The vocabulary helps: a *dummy* fills a parameter, a *stub* returns canned answers, a *fake* is a working lightweight implementation (an in-memory repository), a *spy* records calls, and a *mock* is set up with expectations that the test verifies. Libraries such as NSubstitute and Moq generate stubs, spies and mocks at run time from interfaces.",
      "### What to replace",
      "Replace dependencies that make tests slow, nondeterministic or dangerous: the network, the file system, the clock, randomness, email and payment providers. Keep pure domain logic real. A test of `CheckoutService` should use the real `PricingRules` and a fake payment gateway, not mocks for both, because the pricing rules are exactly what the test should exercise.",
      "### The cost of over-mocking",
      "When every collaborator is a mock, the test restates the implementation line by line: 'when the calculator is asked for X, return Y; then verify the repository was called with Z'. Such tests pass even if the real calculator is wrong, and break whenever the implementation is reorganised. Prefer state verification (check the result and the resulting state); use interaction verification only when the interaction is itself the behaviour, such as 'an email was sent' or 'a message was published'.",
      "### Use the ready-made fakes",
      "Microsoft ships test doubles for common infrastructure: `FakeTimeProvider` for time, `FakeLogger` and `FakeLogCollector` for logging assertions, and `TestServer`/`WebApplicationFactory` for HTTP. EF Core can run against SQLite in memory or a real database in a container. Hand-written fakes are often clearer than mocking-library setup for repositories and gateways that many tests use."
    ],
    examples: [
      c`
// Boundaries (network, time) are replaced; pure logic stays real
var payments = Substitute.For<IPaymentGateway>();
payments.ChargeAsync(Arg.Any<Money>(), "tok_visa", Arg.Any<CancellationToken>())
        .Returns(PaymentResult.Success("ch_123"));
var clock = new FakeTimeProvider();

var service = new CheckoutService(payments, new PricingRules(), clock);   // real PricingRules
var result = await service.CheckoutAsync(cart, cardToken: "tok_visa", CancellationToken.None);

Assert.True(result.Succeeded);
Assert.Equal(38.97m, result.AmountCharged);
`,
      c`
// Over-mocked: the test restates the implementation and passes even if the maths is wrong
var calculator = Substitute.For<IPriceCalculator>();
calculator.Subtotal(cart).Returns(37.80m);
calculator.Discount(cart, coupon).Returns(3.78m);
calculator.Total(37.80m, 3.78m, 4.95m).Returns(38.97m);

// Better: the real, pure rules, and an assertion on the result
var total = new PricingRules().Total(cart, coupon);
Assert.Equal(38.97m, total);
`,
      c`
// NSubstitute: terse, reads like normal method calls
var stock = Substitute.For<IStockService>();
stock.GetAvailableAsync("BEANS-1KG", Arg.Any<CancellationToken>()).Returns(12);
// ... act ...
await stock.Received(1).ReserveAsync("BEANS-1KG", 2, Arg.Any<CancellationToken>());

// Moq: the same setup and verification
var stockMock = new Mock<IStockService>();
stockMock.Setup(s => s.GetAvailableAsync("BEANS-1KG", It.IsAny<CancellationToken>())).ReturnsAsync(12);
// ... act with stockMock.Object ...
stockMock.Verify(s => s.ReserveAsync("BEANS-1KG", 2, It.IsAny<CancellationToken>()), Times.Once);
`,
      c`
await service.CancelAsync(orderId, ct);

// State first: the order is cancelled and the stock was returned
var order = await orders.GetAsync(orderId, ct);
Assert.Equal(OrderStatus.Cancelled, order.Status);
Assert.Equal(12, await stock.GetAvailableAsync("BEANS-1KG", ct));

// Interaction: the email IS the behaviour and leaves no other observable state
await mailer.Received(1).SendAsync(
    Arg.Is<Email>(e => e.To == "li@example.com" && e.Subject.Contains("cancelled")),
    Arg.Any<CancellationToken>());
`,
      c`
// Microsoft.Extensions.TimeProvider.Testing and Microsoft.Extensions.Diagnostics.Testing
var clock = new FakeTimeProvider(new DateTimeOffset(2026, 12, 8, 9, 0, 0, TimeSpan.Zero));
var logger = new FakeLogger<RefundService>();
var service = new RefundService(clock, logger);

service.Refund(order, amount: 10m);

var entry = Assert.Single(logger.Collector.GetSnapshot());
Assert.Equal(LogLevel.Information, entry.Level);
Assert.Contains("Refunded 10", entry.Message);
`
    ]
  },

  'assertions': {
    details: [
      "Assertions turn expectations into checks. Every framework has built-in ones (`Assert.Equal`, `Assert.Throws`), and assertion libraries add fluent syntax, richer comparisons and, most importantly, better failure messages. When a test fails in CI at night, the message is all you have, so 'Expected order.Total to be 38.97M, but found 42.75M' beats 'Assert.Equal() Failure'.",
      "### Licensing changes",
      "FluentAssertions was the most popular assertion library for years. Starting with version 8 (January 2025) it requires a paid licence for commercial use; version 7 remains under the Apache 2.0 licence. **AwesomeAssertions** is a community fork of version 7 that keeps the same API and namespace style under an open licence, so migrating is usually a package swap and a namespace change. **Shouldly** is another free option with a concise `x.ShouldBe(y)` style.",
      "### Structural comparison",
      "Comparing DTOs and API responses property by property with individual asserts is tedious and easy to get wrong. Equivalency assertions (`BeEquivalentTo`, `ShouldBeEquivalentTo`) compare object graphs structurally, with options to exclude volatile members, ignore ordering in collections, or compare only the members of the expectation. They are particularly useful for integration tests of HTTP endpoints.",
      "### Consistency wins",
      "The built-in assertions are perfectly adequate, and xUnit's have improved messages in recent versions. What matters is choosing one style per codebase, using the most specific assertion available (`Assert.Single`, `Assert.Contains`, `Should().ContainSingle()`), and asserting on exceptions precisely (type and relevant message) rather than catching everything."
    ],
    examples: [
      { lang: 'xml', src: c`
<!-- FluentAssertions 8.x and later: a paid licence is required for commercial use (since January 2025) -->
<PackageReference Include="FluentAssertions" Version="8.*" />

<!-- Option 1: stay on the last Apache 2.0 major version -->
<PackageReference Include="FluentAssertions" Version="[7.0.0,8.0.0)" />

<!-- Option 2: switch to the open-licence fork with the same API -->
<PackageReference Include="AwesomeAssertions" />   <!-- version set in Directory.Packages.props -->
` },
      c`
// Package AwesomeAssertions: the FluentAssertions 7 API, Apache 2.0 licensed
using AwesomeAssertions;

order.Status.Should().Be(OrderStatus.Paid);
order.Lines.Should().HaveCount(2).And.OnlyContain(l => l.Quantity > 0);
order.Total.Should().BeApproximately(38.97m, 0.01m);

Func<Task> reserveTooMany = () => stock.ReserveAsync("BEANS-1KG", 999, ct);
await reserveTooMany.Should().ThrowAsync<OutOfStockException>().WithMessage("*BEANS-1KG*");
// Migrating: swap the package and change 'using FluentAssertions;' to 'using AwesomeAssertions;'
`,
      c`
using Shouldly;

order.Status.ShouldBe(OrderStatus.Paid);
order.Lines.Count.ShouldBe(2);
order.Total.ShouldBe(38.97m);
customer.Email.ShouldEndWith("@example.com");

await Should.ThrowAsync<OutOfStockException>(() => stock.ReserveAsync("BEANS-1KG", 999, ct));
// Failure messages quote your code:
//   order.Total should be 38.97m but was 42.75m
`,
      c`
Assert.Equal(OrderStatus.Paid, order.Status);
Assert.Equal(2, order.Lines.Count);
Assert.All(order.Lines, line => Assert.True(line.Quantity > 0));

var beans = Assert.Single(order.Lines, l => l.Sku == "BEANS-1KG");   // exactly one, and returns it
Assert.Equal(2, beans.Quantity);

var ex = await Assert.ThrowsAsync<OutOfStockException>(() => stock.ReserveAsync("BEANS-1KG", 999, ct));
Assert.Contains("BEANS-1KG", ex.Message);
`,
      c`
var response = await client.GetFromJsonAsync<OrderDto>("/api/orders/1042", ct);

// Compare the graph structurally against just the members we care about
response.Should().BeEquivalentTo(new
{
    Id = 1042,
    Status = "Paid",
    Lines = new[] { new { Sku = "BEANS-1KG", Quantity = 2 } }
}, options => options.ExcludingMissingMembers());   // server-generated fields are ignored

// Shouldly: response.ShouldBeEquivalentTo(expectedDto);
`
    ]
  },

  'integration-tests': {
    details: [
      "Integration tests check that the pieces work together: routing, model binding, validation, authorization, dependency injection, EF Core queries against a real database, JSON serialization and middleware. These are exactly the places where unit tests with mocks give false confidence, because the mocks encode your assumptions about the framework rather than its real behaviour.",
      "### WebApplicationFactory",
      "`Microsoft.AspNetCore.Mvc.Testing` provides `WebApplicationFactory<TEntryPoint>`, which boots your real application in memory using `TestServer`, with the same `Program.cs`, configuration and pipeline. `CreateClient()` returns an `HttpClient` that sends requests straight into the pipeline without opening a network port. The test project needs to see the `Program` class, which top-level statements make internal; add `public partial class Program { }` (ASP.NET Core 10 generates this for you).",
      "### Replacing what you must",
      "Override configuration and services in `ConfigureWebHost`, typically with `ConfigureTestServices`: point the connection string at a test database, replace the payment gateway and email sender with fakes, install a fake clock, and add a test authentication handler so tests can act as different users and roles. Keep everything else real; the value of these tests is that they run your actual wiring.",
      "### A real database",
      "The EF Core in-memory provider is not a relational database: it ignores constraints, transactions, case sensitivity and SQL translation, so tests can pass there and fail in production. Run a real engine instead, ideally the same one as production, started with Testcontainers. Apply migrations once, then reset data between tests with a tool such as Respawn, transactions that roll back, or a fresh database per test class."
    ],
    examples: [
      c`
// Program.cs (last line): lets the test project reference Program.
// ASP.NET Core 10 generates this automatically; earlier versions need the line.
public partial class Program { }

// Shop.Api.Tests
public sealed class HealthTests(WebApplicationFactory<Program> factory)
    : IClassFixture<WebApplicationFactory<Program>>
{
    [Fact]
    public async Task Liveness_endpoint_reports_healthy()
    {
        HttpClient client = factory.CreateClient();      // in-memory TestServer, no network port
        var response = await client.GetAsync("/health/live", TestContext.Current.CancellationToken);
        response.EnsureSuccessStatusCode();
    }
}
`,
      c`
public sealed class ShopApiFactory : WebApplicationFactory<Program>
{
    public FakePaymentGateway Payments { get; } = new();
    public FakeTimeProvider Clock { get; } = new(new DateTimeOffset(2026, 12, 8, 9, 0, 0, TimeSpan.Zero));

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.ConfigureTestServices(services =>
        {
            services.RemoveAll<IPaymentGateway>();
            services.AddSingleton<IPaymentGateway>(Payments);      // no real card charges
            services.RemoveAll<TimeProvider>();
            services.AddSingleton<TimeProvider>(Clock);
        });
    }
}
`,
      c`
// EF Core InMemory has no SQL, constraints or transactions: a test can pass there
// and the same query fail on PostgreSQL. Use the real engine in a container.
public sealed class ShopApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    private readonly PostgreSqlContainer _db = new PostgreSqlBuilder().WithImage("postgres:17-alpine").Build();

    public async ValueTask InitializeAsync()
    {
        await _db.StartAsync();
        using var scope = Services.CreateScope();          // builds the host with the setting below
        await scope.ServiceProvider.GetRequiredService<ShopDb>().Database.MigrateAsync();
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder) =>
        builder.UseSetting("ConnectionStrings:Shop", _db.GetConnectionString());

    public override async ValueTask DisposeAsync()
    {
        await _db.DisposeAsync();
        await base.DisposeAsync();
    }
}
`,
      c`
public sealed class TestAuthHandler(IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger, UrlEncoder encoder)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        string user = Request.Headers["X-Test-User"].ToString();
        if (user.Length == 0) return Task.FromResult(AuthenticateResult.NoResult());

        var claims = new List<Claim> { new("sub", user), new(ClaimTypes.Name, user) };
        foreach (var role in Request.Headers["X-Test-Roles"].ToString().Split(',', StringSplitOptions.RemoveEmptyEntries))
            claims.Add(new Claim(ClaimTypes.Role, role));

        var principal = new ClaimsPrincipal(new ClaimsIdentity(claims, "Test"));
        return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(principal, "Test")));
    }
}
// In ConfigureTestServices:
//   services.AddAuthentication("Test").AddScheme<AuthenticationSchemeOptions, TestAuthHandler>("Test", _ => { });

// A test: customers must not be able to issue refunds
//   client.DefaultRequestHeaders.Add("X-Test-User", "cus_381");
//   client.DefaultRequestHeaders.Add("X-Test-Roles", "customer");
//   Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync("/api/orders/1042/refunds", new { amount = 10 })).StatusCode);
`,
      c`
// Respawn: delete all rows in foreign-key order between tests, keeping schema and migrations
public sealed class DatabaseResetter(string connectionString)
{
    private Respawner? _respawner;

    public async Task ResetAsync()
    {
        await using var conn = new NpgsqlConnection(connectionString);
        await conn.OpenAsync();
        _respawner ??= await Respawner.CreateAsync(conn, new RespawnerOptions
        {
            DbAdapter = DbAdapter.Postgres,
            SchemasToInclude = ["public"],
            TablesToIgnore = ["__EFMigrationsHistory"]
        });
        await _respawner.ResetAsync(conn);        // call at the start of each test
    }
}
`
    ]
  },

  'testcontainers': {
    details: [
      "Testcontainers is a library that starts real infrastructure (databases, message brokers, caches, cloud emulators) in Docker containers from your test code, and removes them afterwards. Instead of sharing a fragile test database or mocking SQL, each test run gets clean, disposable instances of exactly the services production uses.",
      "### How it works",
      "You build a container definition, usually with a module such as `PostgreSqlBuilder`, `MsSqlBuilder`, `RedisBuilder` or `RabbitMqBuilder`, then call `StartAsync`. Testcontainers pulls the image if needed, starts the container on a random free port, waits until the service is actually ready, and gives you a connection string. A sidecar container (Ryuk) cleans up even if the test process crashes.",
      "### Keeping tests fast",
      "Starting a container takes a few seconds, so start it once and share it: per test class with a class fixture, or across many classes with a collection fixture. Apply migrations once at startup and reset data between tests rather than restarting the container. Pin image tags (`postgres:17-alpine`) so runs are reproducible, and prefer small images.",
      "### Combining with the rest of the test stack",
      "Testcontainers pairs naturally with `WebApplicationFactory`: start the containers in the factory's `InitializeAsync` and pass their connection strings into the app's configuration in `ConfigureWebHost`. It requires a Docker-compatible runtime on developer machines (Docker Desktop, Rancher Desktop, Podman, Colima) and CI agents; hosted Linux agents on GitHub Actions and Azure Pipelines have Docker available."
    ],
    examples: [
      c`
var postgres = new PostgreSqlBuilder().WithImage("postgres:17-alpine").Build();       // Testcontainers.PostgreSql
var sqlServer = new MsSqlBuilder().WithImage("mcr.microsoft.com/mssql/server:2022-latest").Build();  // .MsSql
var redis = new RedisBuilder().WithImage("redis:7-alpine").Build();                    // .Redis
var rabbit = new RabbitMqBuilder().WithImage("rabbitmq:4-management").Build();         // .RabbitMq

await Task.WhenAll(postgres.StartAsync(), redis.StartAsync());   // waits until each is ready
Console.WriteLine(postgres.GetConnectionString());
// Host=127.0.0.1;Port=49153;Database=postgres;Username=postgres;Password=postgres
`,
      c`
public sealed class PostgresFixture : IAsyncLifetime
{
    public PostgreSqlContainer Db { get; } = new PostgreSqlBuilder().WithImage("postgres:17-alpine").Build();

    public ValueTask InitializeAsync() => new(Db.StartAsync());   // a few seconds, once
    public ValueTask DisposeAsync() => Db.DisposeAsync();
}

[CollectionDefinition("postgres")]
public sealed class PostgresCollection : ICollectionFixture<PostgresFixture> { }

[Collection("postgres")]
public sealed class OrderRepositoryTests(PostgresFixture pg)
{
    [Fact]
    public async Task Saved_orders_can_be_found_by_reference()
    {
        await using var db = TestDb.Create(pg.Db.GetConnectionString());
        await db.Database.MigrateAsync();
        db.Orders.Add(new Order { Reference = "ORD-00001042" });
        await db.SaveChangesAsync();

        Assert.NotNull(await db.Orders.SingleOrDefaultAsync(o => o.Reference == "ORD-00001042"));
    }
}
`,
      c`
public sealed class ShopApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    private readonly PostgreSqlContainer _db = new PostgreSqlBuilder().WithImage("postgres:17-alpine").Build();
    private readonly RedisContainer _redis = new RedisBuilder().WithImage("redis:7-alpine").Build();

    public async ValueTask InitializeAsync() =>
        await Task.WhenAll(_db.StartAsync(), _redis.StartAsync());

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("ConnectionStrings:Shop", _db.GetConnectionString());
        builder.UseSetting("ConnectionStrings:Redis", _redis.GetConnectionString());
    }

    public override async ValueTask DisposeAsync()
    {
        await _db.DisposeAsync();
        await _redis.DisposeAsync();
        await base.DisposeAsync();
    }
}
`,
      { name: '.github/workflows/test.yml', lang: 'yaml', src: c`
# Hosted ubuntu-latest runners have Docker installed, so Testcontainers works as is
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-dotnet@v4
        with:
          dotnet-version: "10.0.x"
      - run: docker info          # fail fast and clearly if no container runtime is available
      - run: dotnet test --configuration Release
# Locally: Docker Desktop, Rancher Desktop, Podman or Colima.
` }
    ]
  },

  'test-data': {
    details: [
      "Tests need data: customers, orders, products, addresses. Creating it inline in every test buries the interesting part (the one value that matters for this test) under a pile of irrelevant setup, and every constructor change breaks dozens of tests. Test data tools make the relevant details visible and keep the rest valid by default.",
      "### Test Data Builders",
      "A builder is a small class with sensible, valid defaults and fluent methods to override specific values: `new OrderBuilder().Paid().WithLine(\"BEANS-1KG\", 3, 18.90m).Build()`. Each test states only what matters to it, and when the `Order` constructor changes, only the builder needs updating. Builders can also encode common scenarios (`.ForGoldCustomer()`, `.Shipped()`) using domain language.",
      "### Generated data",
      "**Bogus** generates realistic fake data (names, emails, addresses, company names, lorem ipsum) in many locales, which is valuable for demos, load tests, UI screenshots and catching assumptions such as 'names never contain apostrophes'. **AutoFixture** creates anonymous values automatically for any type, so tests that do not care about specific values need no setup; `[AutoData]` theories inject them as parameters.",
      "### Reproducibility",
      "Random data finds edge cases, but a failure you cannot reproduce is worthless. Use a fixed seed by default, allow overriding it from an environment variable, and print the seed in test output so a failing run can be replayed exactly."
    ],
    examples: [
      c`
// Each test states only what matters to it
var paidOrder  = new OrderBuilder().Paid().Build();
var emptyOrder = new OrderBuilder().WithoutLines().Build();
var bigOrder   = new OrderBuilder().WithLine("GRINDER-PRO", 1, 349m).Build();

public sealed class OrderBuilder
{
    private string _customerId = "cus_test";
    private readonly List<OrderLine> _lines = [new("BEANS-1KG", 1, 18.90m)];   // valid by default
    private OrderStatus _status = OrderStatus.Pending;

    public OrderBuilder ForCustomer(string id) { _customerId = id; return this; }
    public OrderBuilder WithLine(string sku, int qty, decimal price) { _lines.Add(new(sku, qty, price)); return this; }
    public OrderBuilder WithoutLines() { _lines.Clear(); return this; }
    public OrderBuilder Paid() { _status = OrderStatus.Paid; return this; }

    public Order Build() => Order.Rehydrate(_customerId, _lines, _status);
}
`,
      c`
using Bogus;

var customers = new Faker<Customer>("nl")
    .UseSeed(1234)                                        // the same data on every run
    .RuleFor(c => c.Id, f => f.Random.Guid())
    .RuleFor(c => c.Name, f => f.Name.FullName())
    .RuleFor(c => c.Email, (f, c) => f.Internet.Email(c.Name))
    .RuleFor(c => c.City, f => f.Address.City())
    .Generate(500);

// Realistic Dutch names, emails and cities for load tests, demos and UI screenshots
`,
      c`
using AutoFixture.Xunit2;

public sealed class InvoiceTests
{
    [Theory, AutoData]
    public void Invoice_total_is_the_sum_of_its_lines(string customerId, List<InvoiceLine> lines)
    {
        // AutoFixture supplied a customer id and three random lines;
        // the test only cares about the summing rule
        var invoice = new Invoice(customerId, lines);
        Assert.Equal(lines.Sum(l => l.Amount), invoice.Total);
    }
}
`,
      c`
// A randomized test you cannot replay is useless, so fix the seed and print it
int seed = Environment.GetEnvironmentVariable("TEST_SEED") is { } s ? int.Parse(s) : 20261208;
TestContext.Current.TestOutputHelper?.WriteLine($"TEST_SEED={seed}");

var lines = new Faker<CartLine>()
    .UseSeed(seed)
    .RuleFor(l => l.Sku, f => f.PickRandom("BEANS-1KG", "FILTER-100", "MUG-WHITE"))
    .RuleFor(l => l.Quantity, f => f.Random.Int(1, 10))
    .Generate(25);
// To replay a CI failure locally: TEST_SEED=<value from the log> dotnet test
`
    ]
  },

  'snapshot-testing': {
    details: [
      "Snapshot (approval) testing compares a serialized form of the output, such as a JSON response, a rendered email, a generated file or source code, with a previously approved copy stored next to the test. It is ideal for outputs that are large or structured, where writing individual assertions for every field would be tedious and would still miss unexpected changes.",
      "### The workflow",
      "With Verify, the first run of a test writes a `.received` file and fails. You review it, and if it is correct, approve it (rename it or accept it in your diff tool) to become the `.verified` file, which you commit. Later runs compare new output with the verified file; any difference fails the test and opens a diff, so you see exactly what changed.",
      "### Keeping snapshots stable",
      "Values that change on every run (GUIDs, timestamps, machine names, absolute paths) would make snapshots useless. Verify scrubs them automatically, replacing them with stable placeholders like `Guid_1` and `DateTime_1` while preserving whether two values were the same. You can add your own scrubbers and ignore members.",
      "### Using snapshots responsibly",
      "The danger is approving every change without reading it, which turns tests into change detectors that pass whatever the code does. Review snapshot diffs in pull requests like any other code change, keep snapshots focused (a response body, not an entire database dump), and combine them with targeted assertions for the business rules that matter most. Snapshots are particularly effective for testing source generators, where the generated code is the output."
    ],
    examples: [
      c`
using static VerifyXunit.Verifier;

public sealed class ConfirmationEmailTests
{
    [Fact]
    public Task Order_confirmation_email_matches_the_approved_version()
    {
        string html = ConfirmationEmail.Render(TestOrders.TwoLines);
        return Verify(html, extension: "html");
    }
}
// First run fails and writes:
//   ConfirmationEmailTests.Order_confirmation_email_matches_the_approved_version.received.html
// Review it, accept it as .verified.html and commit. Later runs diff against that file.
`,
      c`
[Fact]
public async Task Creating_an_order_returns_the_new_order()
{
    var response = await client.PostAsJsonAsync("/api/orders", TestRequests.TwoLines);
    await Verify(await response.Content.ReadFromJsonAsync<OrderDto>());
}
// The .verified.txt file contains:
// {
//   Id: Guid_1,                    <- volatile values replaced with stable placeholders
//   CreatedAt: DateTimeOffset_1,
//   Status: Pending,
//   Total: 37.80,
//   Lines: [ { Sku: BEANS-1KG, Quantity: 2, UnitPrice: 18.90 } ]
// }
`,
      { lang: 'text', src: c`
A failing snapshot shows a diff:

    Status: Pending,
  - Total: 37.80,
  + Total: 41.58,
    Lines: [ ... ]

Is that the new VAT rule you intended, or a rounding bug? Read the diff before approving.
Accepting every .received file unread turns snapshot tests into change detectors
that pass no matter what the code does.
` },
      c`
// Verify.SourceGenerators: snapshot every file a source generator produces
[Fact]
public Task Generates_a_name_lookup_for_marked_enums()
{
    const string source = """
        namespace Shop;
        [FastNames] public enum OrderStatus { Pending, Paid, Shipped }
        """;

    var compilation = CSharpCompilation.Create("Tests", [CSharpSyntaxTree.ParseText(source)]);
    GeneratorDriver driver = CSharpGeneratorDriver.Create(new EnumNamesGenerator())
        .RunGenerators(compilation);

    return Verify(driver);    // writes OrderStatusNames.g.cs as a verified snapshot
}
`
    ]
  },

  'architecture-tests': {
    details: [
      "Architecture decisions (the domain does not depend on infrastructure, endpoints go through application services, handlers are internal) are easy to agree on and easy to erode one convenient shortcut at a time. Architecture tests turn those decisions into automated checks that run with the rest of the test suite, so a violation fails the build instead of slipping through review.",
      "### How they work",
      "Libraries such as **NetArchTest.Rules** and **ArchUnitNET** load your compiled assemblies, inspect types and their dependencies through metadata, and offer a fluent API for rules: types in this namespace should not depend on that namespace; classes ending in `Handler` should be sealed and internal; controllers should not reference `DbContext`. A failing rule reports the offending types by name.",
      "### Choosing rules",
      "Write rules that protect boundaries people could break accidentally and that matter: dependency direction between layers, isolation between modules in a modular monolith, framework types kept out of the domain. Each rule should map to a documented decision (an ADR or architecture note), so a failure leads to a conversation about the design rather than a workaround. Avoid style rules that analyzers or formatters already enforce.",
      "### Complementing project references",
      "Splitting code into projects already prevents some violations: if `Shop.Domain` does not reference `Shop.Infrastructure`, the compiler stops a dependency. Architecture tests cover what references cannot express: rules inside a single project, rules about framework assemblies every project can see, naming and visibility conventions, and module boundaries in a monolith that lives in one project."
    ],
    examples: [
      c`
using NetArchTest.Rules;

public sealed class LayerTests
{
    [Fact]
    public void Domain_does_not_depend_on_infrastructure_or_ef_core()
    {
        var result = Types.InAssembly(typeof(Order).Assembly)
            .ShouldNot()
            .HaveDependencyOnAny("Shop.Infrastructure", "Microsoft.EntityFrameworkCore")
            .GetResult();

        Assert.True(result.IsSuccessful,
            "Violations: " + string.Join(", ", result.FailingTypeNames ?? []));
    }
}
`,
      c`
// ADR-007: "Command handlers are internal and sealed; only commands and queries are public."
[Fact]
public void Handlers_are_internal_and_sealed()
{
    var result = Types.InAssembly(typeof(PlaceOrderHandler).Assembly)
        .That().HaveNameEndingWith("Handler")
        .Should().NotBePublic()
        .And().BeSealed()
        .GetResult();

    Assert.True(result.IsSuccessful,
        "Not internal/sealed: " + string.Join(", ", result.FailingTypeNames ?? []));
}
`,
      c`
// Meaningful: protects a boundary that is easy to break by accident
var endpointsBypassServices = Types.InAssembly(typeof(Program).Assembly)
    .That().ResideInNamespace("Shop.Api.Endpoints")
    .ShouldNot().HaveDependencyOn("Shop.Api.Persistence")   // endpoints go through application services
    .GetResult();

// Noise: style that analyzers and code review already handle
// Types.InAssembly(...).Should().HaveNameMatching("^[A-Z]").GetResult();
`,
      { lang: 'text', src: c`
Project references already enforce:
  Shop.Domain has no reference to Shop.Infrastructure   -> a violation will not compile

Architecture tests cover what references cannot:
  - rules inside ONE project: Shop.Api.Endpoints must not use Shop.Api.Persistence
  - framework assemblies every project can see:
      nothing in Shop.Domain may use System.Net.Http or Microsoft.AspNetCore
  - naming and visibility: classes ending in "Handler" are internal and sealed
  - module boundaries in a modular monolith that lives in a single project
` }
    ]
  },

  'mutation-testing': {
    details: [
      "Code coverage tells you which lines your tests executed, not whether the tests would notice if those lines were wrong. Mutation testing measures that directly: a tool makes many small changes (**mutants**) to your production code, such as turning `>=` into `>`, `+` into `-`, `true` into `false` or deleting a statement, and runs your tests against each one. If a test fails, the mutant is **killed**; if all tests still pass, it **survived**, which means no test checks that behaviour.",
      "### Reading the score",
      "The mutation score is killed mutants divided by total mutants. A suite with 95% line coverage can easily have a mutation score of 50% if its tests execute code without asserting results. Surviving mutants are concrete: 'changing `quantity >= 10` to `quantity > 10` broke no test' tells you exactly which boundary case is missing. Some survivors are equivalent mutants that do not change behaviour, or reveal dead code worth deleting.",
      "### Stryker.NET in practice",
      "Stryker.NET is the standard tool for .NET. Mutation testing is computationally expensive, because it runs the tests once per mutant, so point it at the code where correctness matters most: domain logic, pricing, calculations and validation, not generated code or thin controllers. Stryker uses coverage analysis to run only the tests that cover each mutant, and produces an HTML report that shows each surviving mutant in context.",
      "### Making it part of the workflow",
      "Run it incrementally in pull requests on changed files (`--since`), set a threshold (`--break-at`) to stop the score from dropping, and keep full runs for nightly builds. Treat the score as a guide for writing better tests, not a target to game."
    ],
    examples: [
      { lang: 'text', src: c`
Stryker.NET report for Shop.Domain / Pricing

  Mutants: 142   Killed: 121   Survived: 15   No coverage: 6
  Mutation score: 85.2%          Line coverage: 97%

  Survived:
    PricingRules.cs:31    if (quantity >= 10)   was mutated to   if (quantity > 10)
    Every test still passed: no test checks exactly 10 units.
` },
      { lang: 'sh', src: c`
dotnet tool install -g dotnet-stryker

cd tests/Shop.Domain.Tests
dotnet stryker --project Shop.Domain.csproj \
  --mutate "**/Pricing/**/*.cs" \
  --reporter html --reporter progress
# Mutating only the pricing rules takes minutes; the whole solution could take hours.
` },
      c`
// Production code
public decimal BulkDiscount(int quantity) => quantity >= 10 ? 0.10m : 0m;

// Stryker turned ">=" into ">" and no test failed. Add the boundary cases:
[Theory]
[InlineData(9, 0)]
[InlineData(10, 10)]       // kills the mutant
[InlineData(11, 10)]
public void Bulk_discount_starts_at_ten_units(int quantity, int expectedPercent) =>
    Assert.Equal(expectedPercent / 100m, new PricingRules().BulkDiscount(quantity));
`,
      { lang: 'sh', src: c`
# Pull requests: mutate only files changed since main, so it finishes in minutes
dotnet stryker --since:main --reporter cleartext --reporter dashboard

# Fail the build if the score for the changed code drops below 75%
dotnet stryker --since:main --break-at 75
` }
    ]
  },

  'benchmarking': {
    details: [
      "Performance intuition is often wrong, and naive timing with `Stopwatch` in a loop is misleading: the first iterations include JIT compilation and tiering, the JIT may remove code whose result is unused, and noise from the OS and other processes swamps small differences. **BenchmarkDotNet** handles all of this: it runs each benchmark in a separate process, warms it up, runs many iterations, detects outliers and reports statistics.",
      "### Setting up a benchmark",
      "A benchmark project is a console app with classes whose methods are marked `[Benchmark]`. `[Params]` runs each benchmark for several input sizes, `[GlobalSetup]` prepares data outside the measured code, and `[Benchmark(Baseline = true)]` adds a ratio column comparing alternatives. Always build and run in Release without a debugger; BenchmarkDotNet refuses or warns otherwise, because Debug builds are not optimised.",
      "### Measure allocations too",
      "`[MemoryDiagnoser]` adds the bytes allocated per operation and GC counts. In server code, allocations often matter more than raw speed: an approach that is slightly slower but allocates nothing can win under load because it reduces garbage collection. Return the result of the benchmarked work (or pass sequences to a `Consumer`) so the JIT cannot eliminate it as dead code.",
      "### Keep perspective",
      "A micro-benchmark answers a narrow question, such as which of two parsing approaches is faster for 40-character strings on this machine. Whether that matters depends on how much of a real request it represents. Confirm improvements with profiling (`dotnet-trace`, `dotnet-counters`, PerfView, the Visual Studio profiler) and realistic load tests before rewriting code for speed."
    ],
    examples: [
      { lang: 'sh', src: c`
dotnet run -c Release --project benchmarks/Shop.Benchmarks

# In Debug, BenchmarkDotNet stops with a validation error along the lines of:
#   "Assembly Shop.Benchmarks which defines benchmarks is non-optimized"
# Run a subset:
dotnet run -c Release --project benchmarks/Shop.Benchmarks -- --filter "*SkuParser*"
` },
      c`
[MemoryDiagnoser]
public class SkuParserBenchmarks
{
    private const string Line = "2026-12-08;ORD-1042;BEANS-1KG;3;18.90";

    [Benchmark(Baseline = true)]
    public string Split() => Line.Split(';')[2];       // an array plus five strings

    [Benchmark]
    public string Span()                                // one string: the result
    {
        ReadOnlySpan<char> s = Line;
        for (int i = 0; i < 2; i++) s = s[(s.IndexOf(';') + 1)..];
        return s[..s.IndexOf(';')].ToString();
    }
}
// The report shows Mean, Ratio and Allocated per method. Expect the Span version to
// allocate only its 9-character result, and Split to allocate several times more.
`,
      c`
[MemoryDiagnoser]
public class SkuLookupBenchmarks
{
    [Params(10, 1_000, 100_000)]
    public int Size;

    private List<string> _list = null!;
    private HashSet<string> _set = null!;
    private string _target = "";

    [GlobalSetup]
    public void Setup()
    {
        _list = Enumerable.Range(0, Size).Select(i => $"SKU-{i:D6}").ToList();
        _set = [.. _list];
        _target = _list[^1];                           // worst case for the list
    }

    [Benchmark(Baseline = true)] public bool ListContains() => _list.Contains(_target);
    [Benchmark] public bool HashSetContains() => _set.Contains(_target);
}
// The Ratio column shows the gap growing with Size: similar at 10, enormous at 100,000
`,
      c`
public class TaxBenchmarks
{
    private readonly Consumer _consumer = new();
    private readonly List<Order> _orders = TestOrders.Generate(1_000);

    [Benchmark]
    public void Bad() => TaxCalculator.Compute(100m, 0.21m);       // unused result: may be eliminated

    [Benchmark]
    public decimal Good() => TaxCalculator.Compute(100m, 0.21m);   // returned: BenchmarkDotNet consumes it

    [Benchmark]
    public void LazySequence() =>
        _orders.Where(o => o.Total > 50m).Consume(_consumer);      // forces full enumeration
}
`,
      { lang: 'sh', src: c`
# The micro-benchmark says the new serializer is 3x faster. Is checkout faster?
dotnet-counters monitor -n Shop.Api System.Runtime Microsoft.AspNetCore.Hosting
dotnet-trace collect -n Shop.Api --profile cpu-sampling --duration 00:00:30

# Open the .nettrace in PerfView or Visual Studio. If serialization was 2% of request
# time, a 3x improvement saves about 1.3%. Confirm with a realistic load test (k6, NBomber).
` }
    ]
  },

  'tdd': {
    details: [
      "Test-driven development is a short, repeated cycle: write a small test for the next piece of behaviour and watch it fail (**red**), write the simplest code that makes it pass (**green**), then improve the design of both production and test code while all tests stay green (**refactor**). Each cycle takes minutes.",
      "### Why the failing step matters",
      "Seeing the test fail, for the reason you expect, proves that it can detect the missing behaviour. A test written after the code may pass for the wrong reason (it asserts on the wrong thing, or never reaches the code) and give false confidence. If a new test passes immediately, the behaviour already exists or the test is wrong; both are worth knowing.",
      "### Small steps from real requirements",
      "Each test should come from a requirement or acceptance criterion and add one behaviour: standard shipping costs 4.95, orders over 50 ship free, bulky items never ship free, gold members always ship free. Small steps keep you close to a working state, make failures easy to diagnose, and produce a suite where each test documents one rule. Refactor only when green, so you always know whether a change broke something.",
      "### Effects on design",
      "Writing the test first forces you to use the code before it exists, which pushes towards clear inputs and outputs, explicit dependencies passed in rather than created inside, and small units with one responsibility. **Outside-in** TDD starts from an acceptance test at the boundary (an HTTP endpoint or use case) and uses it to drive the inner units; **inside-out** starts from domain units. TDD is a discipline for non-trivial behaviour; trivial glue code can be covered by higher-level tests."
    ],
    examples: [
      { name: '1-Red.cs', src: c`
[Fact]
public void Orders_over_50_euros_ship_free()
{
    var cart = new CartBuilder().WithLine("BEANS-1KG", quantity: 3, unitPrice: 18.90m).Build();   // 56.70

    Assert.Equal(0m, ShippingPolicy.For(cart));
}
// Run it before changing ShippingPolicy:
//   Assert.Equal() Failure: Values differ
//   Expected: 0
//   Actual:   4.95
// It fails for the expected reason (shipping is still charged), not with a
// NullReferenceException or an unrelated error. The test has proved it can fail.
` },
      c`
// Requirement: "Free shipping over 50 EUR, except bulky items. Gold members always ship free."
// One behaviour per test, added one at a time (red, green, refactor each):
public sealed class ShippingPolicyTests
{
    [Fact] public void Standard_shipping_costs_4_95() =>
        Assert.Equal(4.95m, ShippingPolicy.For(Carts.WithSubtotal(20m)));

    [Fact] public void Orders_over_50_euros_ship_free() =>
        Assert.Equal(0m, ShippingPolicy.For(Carts.WithSubtotal(56.70m)));

    [Fact] public void Bulky_items_never_ship_free() =>
        Assert.Equal(4.95m, ShippingPolicy.For(Carts.WithSubtotal(80m).WithBulkyItem()));

    [Fact] public void Gold_members_always_ship_free() =>
        Assert.Equal(0m, ShippingPolicy.For(Carts.WithSubtotal(10m).ForGoldMember()));
}
`,
      c`
// Green, but the rules are tangled and the numbers are magic
public static decimal For(Cart cart) =>
    cart.Customer.Tier == Tier.Gold ? 0m :
    cart.HasBulkyItems ? 4.95m :
    cart.Subtotal > 50m ? 0m : 4.95m;

// Refactored with every test still green, running them after each small change
private const decimal StandardFee = 4.95m;
private const decimal FreeShippingThreshold = 50m;

public static decimal For(Cart cart) => QualifiesForFreeShipping(cart) ? 0m : StandardFee;

private static bool QualifiesForFreeShipping(Cart cart) =>
    cart.Customer.Tier == Tier.Gold
    || (!cart.HasBulkyItems && cart.Subtotal > FreeShippingThreshold);
`,
      c`
// Hard to test first: dependencies are created inside the method
//   public void Send(int orderId)
//   {
//       var db = new ShopDb();              // a real database
//       var now = DateTime.Now;             // the real clock
//       new SmtpClient("smtp.contoso.example").Send(...);
//   }

// Writing the test first pushes you towards explicit inputs and dependencies
public sealed class InvoiceSender(IOrderRepository orders, TimeProvider clock, IMailer mailer)
{
    public async Task SendAsync(int orderId, CancellationToken ct)
    {
        var order = await orders.GetAsync(orderId, ct);
        var invoice = Invoice.For(order, issuedAt: clock.GetUtcNow());
        await mailer.SendAsync(order.CustomerEmail, invoice.Subject, invoice.Body, ct);
    }
}
`,
      c`
// 1. Outside: an acceptance test through the HTTP API. It fails: the endpoint does not exist.
[Fact]
public async Task Customer_can_apply_a_coupon_to_their_cart()
{
    var client = factory.CreateClientFor(customer: "cus_381");
    await client.PostAsJsonAsync("/api/cart/items", new { sku = "BEANS-1KG", quantity = 2 });

    var response = await client.PostAsJsonAsync("/api/cart/coupon", new { code = "SAVE10" });

    var cart = await response.Content.ReadFromJsonAsync<CartDto>();
    Assert.Equal(3.78m, cart!.Discount);
}
// 2. It drives the inner unit tests, written one by one while implementing:
//    CouponCodeTests -> CouponValidatorTests -> CartDiscountTests
// 3. The acceptance test turns green when the inner pieces are done.
`
    ]
  },

  'testing-time': {
    details: [
      "Code that depends on the current time is one of the most common sources of flaky and untestable code: coupons that expire, sessions that time out, reports for 'yesterday', retry delays, scheduled jobs. Calling `DateTime.UtcNow` or `Task.Delay` directly hard-wires the real clock, so tests either cannot cover the behaviour or must sleep for real, making them slow and unreliable.",
      "### TimeProvider",
      "`TimeProvider` (.NET 8) is the standard abstraction for time. It provides `GetUtcNow()`, `GetLocalNow()`, the local time zone, high-resolution timestamps and `CreateTimer`. The BCL accepts it in `Task.Delay`, `Task.WaitAsync`, `PeriodicTimer` and `CancellationTokenSource`. Production code takes a `TimeProvider` through its constructor and DI registers `TimeProvider.System`.",
      "### FakeTimeProvider",
      "`FakeTimeProvider` from Microsoft.Extensions.TimeProvider.Testing is a controllable clock for tests. `SetUtcNow` jumps to a specific moment and `Advance` moves time forward, firing every timer, delay and periodic tick that becomes due, synchronously and instantly. A test can verify that a reservation is released after exactly 15 minutes, or that a job runs every 24 hours, in milliseconds of real time.",
      "### The same idea for other sources of nondeterminism",
      "Randomness and identifiers deserve the same treatment: inject `Random` (seeded in tests, `Random.Shared` in production) or an id generator instead of calling `Random.Shared` or `Guid.NewGuid()` deep inside business logic. Time zones are another hidden input: pass them explicitly or read them from the `TimeProvider` so tests do not depend on the machine's settings."
    ],
    examples: [
      c`
// Package Microsoft.Extensions.TimeProvider.Testing
using Microsoft.Extensions.Time.Testing;

var defaultClock = new FakeTimeProvider();      // starts at 2000-01-01 00:00:00 UTC
var newYearsEve = new FakeTimeProvider(new DateTimeOffset(2026, 12, 31, 23, 59, 0, TimeSpan.Zero));

// Production code takes TimeProvider; DI registers TimeProvider.System
var subscriptions = new SubscriptionService(newYearsEve);
`,
      c`
var clock = new FakeTimeProvider(new DateTimeOffset(2026, 12, 8, 9, 0, 0, TimeSpan.Zero));
var session = new CheckoutSession(clock, timeout: TimeSpan.FromMinutes(20));

clock.Advance(TimeSpan.FromMinutes(19));
Assert.False(session.IsExpired);

clock.Advance(TimeSpan.FromMinutes(2));        // also fires any timers that became due
Assert.True(session.IsExpired);

clock.SetUtcNow(new DateTimeOffset(2027, 1, 1, 0, 0, 0, TimeSpan.Zero));   // jump to a specific moment
`,
      c`
[Fact]
public async Task Reminder_email_is_sent_every_24_hours()
{
    var clock = new FakeTimeProvider();
    var mailer = new RecordingMailer();
    using var cts = new CancellationTokenSource();

    // ReminderWorker loops on: new PeriodicTimer(TimeSpan.FromHours(24), clock)
    var worker = new ReminderWorker(clock, mailer);
    Task run = worker.RunAsync(cts.Token);

    clock.Advance(TimeSpan.FromHours(24));
    clock.Advance(TimeSpan.FromHours(24));
    await mailer.WaitForCountAsync(2);          // 48 hours pass instantly

    cts.Cancel();
    Assert.Equal(2, mailer.Sent.Count);
}
`,
      c`
// Randomness: inject Random. Production passes Random.Shared, tests pass a seeded instance.
var generator = new CouponCodeGenerator(new Random(42));
var replay = new CouponCodeGenerator(new Random(42));
Assert.Equal(replay.Next(), generator.Next());          // same seed, same codes

public sealed class CouponCodeGenerator(Random random)
{
    private const string Alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // no 0/O or 1/I

    public string Next() => string.Create(8, random, static (span, r) =>
    {
        for (int i = 0; i < span.Length; i++) span[i] = Alphabet[r.Next(Alphabet.Length)];
    });
}

// Identifiers: inject a factory instead of calling Guid.NewGuid() inside business logic
public sealed class OrderFactory(Func<Guid> newId)
{
    public Order Create(string customerId) => new(newId(), customerId);
}
`
    ]
  },

  'code-coverage': {
    details: [
      "Code coverage measures which parts of your code ran during the tests: line coverage counts executed lines, branch coverage counts the outcomes of each decision (both sides of every `if`, each `case`, each `&&` operand). It is a useful tool for finding untested code, and a poor measure of test quality when used as a target.",
      "### Collecting coverage",
      "The `coverlet.collector` package (included in the test project templates) plugs into `dotnet test`: `--collect:\"XPlat Code Coverage\"` writes a Cobertura XML file per test project. Microsoft's own code coverage collector is an alternative that also works with Microsoft.Testing.Platform. CI systems such as GitHub Actions, Azure DevOps and SonarQube can read Cobertura files, and **ReportGenerator** merges them into HTML and Markdown reports showing covered and uncovered lines.",
      "### Reading it well",
      "Uncovered code is genuinely informative: it has no test at all. Covered code is not necessarily tested, since a test can execute a line without asserting anything about its result. Branch coverage is more telling than line coverage, because a one-line conditional can be fully line-covered while half of its behaviour never runs. Exclude code that is not worth measuring, such as generated code, migrations and the composition root, so the numbers reflect what matters.",
      "### Avoid the target trap",
      "Mandating a coverage percentage tends to produce tests written to execute lines rather than to check behaviour, which raises the number while adding little safety. Better uses: look at coverage reports during code review to spot untested branches in changed code, watch the trend rather than an absolute number, and pair coverage with mutation testing to see whether covered code is actually verified."
    ],
    examples: [
      { lang: 'sh', src: c`
dotnet test --collect:"XPlat Code Coverage" --results-directory ./TestResults
# Attachments:
#   TestResults/3f6c1a2e-.../coverage.cobertura.xml
# Uses the coverlet.collector package, which the test project templates include.
` },
      { lang: 'sh', src: c`
dotnet tool install -g dotnet-reportgenerator-globaltool

reportgenerator \
  -reports:"TestResults/**/coverage.cobertura.xml" \
  -targetdir:coverage-report \
  -reporttypes:"Html;MarkdownSummaryGithub"

open coverage-report/index.html      # per-file view with covered and uncovered lines
` },
      c`
public decimal Shipping(Cart cart) =>
    cart.Subtotal > 50m && !cart.HasBulkyItems ? 0m : 4.95m;

[Fact]
public void Large_order_ships_free() =>
    Assert.Equal(0m, new ShippingPolicy().Shipping(new Cart(subtotal: 60m, hasBulkyItems: false)));

// Line coverage:   100%  (the single line ran)
// Branch coverage:  50%  (the "under 50" and "bulky item" outcomes never ran)
`,
      { name: 'coverlet.runsettings', lang: 'xml', src: c`
<RunSettings>
  <DataCollectionRunSettings>
    <DataCollectors>
      <DataCollector friendlyName="XPlat code coverage">
        <Configuration>
          <Format>cobertura</Format>
          <ExcludeByFile>**/Migrations/*.cs,**/*.g.cs</ExcludeByFile>
          <ExcludeByAttribute>GeneratedCodeAttribute,ExcludeFromCodeCoverageAttribute</ExcludeByAttribute>
        </Configuration>
      </DataCollector>
    </DataCollectors>
  </DataCollectionRunSettings>
</RunSettings>

<!-- dotnet test --collect:"XPlat Code Coverage" --settings coverlet.runsettings
     In code: [ExcludeFromCodeCoverage(Justification = "Composition root, covered by integration tests")] -->
` },
      { lang: 'text', src: c`
Module           Line coverage   Mutation score
Shop.Pricing          97%             85%        well tested
Shop.Shipping         95%             41%        lines run, but assertions are weak
Shop.Loyalty          62%             58%        simply under-tested

High coverage with a low mutation score means the tests execute code without checking it.
` }
    ]
  }
});
