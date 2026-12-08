DN.track({
  id: 'testing',
  title: 'Testing',
  ns: 'Testing',
  stage: 'Quality and delivery',
  blurb: 'Unit, integration and architecture tests, test doubles, real dependencies in containers, snapshots, mutation testing, benchmarks and the TDD loop.',
  topics: [
    {
      id: 'unit-testing-xunit',
      title: 'Unit testing with xUnit',
      level: 1,
      tags: ['xunit', 'unit tests', 'theory'],
      summary: 'xUnit is the most common .NET test framework. `[Fact]` marks a test; `[Theory]` with `[InlineData]` runs the same test with several inputs. A new class instance is created for every test, so tests do not share state by accident.',
      points: [
        'Setup goes in the constructor, teardown in `Dispose` or `IAsyncLifetime.DisposeAsync`.',
        'Share expensive setup with class fixtures (`IClassFixture<T>`) or collection fixtures.',
        '`[MemberData]` and `TheoryData<T>` provide strongly typed, complex test cases.',
        '**xUnit v3** (`xunit.v3` package) builds tests as executables, adds `TestContext.Current` (with a cancellation token) and supports the new Microsoft.Testing.Platform runner.',
        'Run with `dotnet test`; filter with `--filter "FullyQualifiedName~Checkout"`.'
      ],
      code: [{ src: c`
public sealed class PriceCalculatorTests
{
    private readonly PriceCalculator _sut = new(taxRate: 0.1m);

    [Fact]
    public void Total_adds_tax_to_the_net_amount()
    {
        decimal total = _sut.Total(100m);

        Assert.Equal(110m, total);
    }

    [Theory]
    [InlineData(0, 0)]
    [InlineData(10, 11)]
    [InlineData(99.99, 109.989)]
    public void Total_for_various_amounts(decimal net, decimal expected) =>
        Assert.Equal(expected, _sut.Total(net));

    [Fact]
    public void Negative_amounts_are_rejected() =>
        Assert.Throws<ArgumentOutOfRangeException>(() => _sut.Total(-1m));

    public static TheoryData<Cart, decimal> Discounts => new()
    {
        { new Cart(items: 1), 0m },
        { new Cart(items: 10), 0.05m }
    };

    [Theory, MemberData(nameof(Discounts))]
    public void Bulk_discount(Cart cart, decimal expected) =>
        Assert.Equal(expected, _sut.DiscountFor(cart));
}
` }],
      qa: [['How does xUnit isolate tests from each other?', 'It creates a new instance of the test class for every test method, so instance fields start fresh each time.']],
      related: ['test-frameworks', 'test-structure', 'tdd']
    },
    {
      id: 'test-frameworks',
      title: 'Choosing a test framework',
      level: 1,
      tags: ['xunit', 'nunit', 'mstest', 'tunit'],
      summary: 'xUnit, NUnit and MSTest are all mature and run through `dotnet test`. TUnit is a newer, source-generated framework. Pick the one your team knows; the habits matter more than the framework.',
      table: {
        title: 'Frameworks side by side',
        head: ['', 'xUnit', 'NUnit', 'MSTest', 'TUnit'],
        rows: [
          ['Test', '`[Fact]`', '`[Test]`', '`[TestMethod]`', '`[Test]`'],
          ['Parameterised', '`[Theory]` + `[InlineData]`', '`[TestCase]`', '`[DataRow]`', '`[Arguments]`'],
          ['Setup', 'Constructor', '`[SetUp]`', '`[TestInitialize]`', '`[Before(Test)]`'],
          ['Instance per test', 'Yes', 'No (per fixture by default)', 'Yes', 'Yes'],
          ['Parallel by default', 'Across classes', 'Opt-in', 'Opt-in', 'Yes'],
          ['Notes', 'Most popular in OSS', 'Rich constraints model', 'Microsoft-maintained', 'Source-generated, AOT-friendly']
        ]
      },
      code: [{ name: 'NUnit', src: c`
[TestFixture]
public class CartTests
{
    private Cart _cart = null!;

    [SetUp] public void SetUp() => _cart = new Cart();

    [TestCase(1, 10.0)]
    [TestCase(3, 30.0)]
    public void Total_is_quantity_times_price(int qty, decimal expected)
    {
        _cart.Add("A", qty, price: 10m);
        Assert.That(_cart.Total, Is.EqualTo(expected));
    }
}
` }, { name: 'MSTest', src: c`
[TestClass]
public class CartTests
{
    [TestMethod]
    [DataRow(1, 10.0)]
    [DataRow(3, 30.0)]
    public void Total_is_quantity_times_price(int qty, double expected)
    {
        var cart = new Cart();
        cart.Add("A", qty, price: 10m);
        Assert.AreEqual((decimal)expected, cart.Total);
    }
}
` }],
      qa: [['What is a key behavioural difference between NUnit and xUnit fixtures?', 'NUnit creates one fixture instance and reuses it for all tests (use SetUp to reset state); xUnit creates a new instance for every test.']],
      related: ['unit-testing-xunit']
    },
    {
      id: 'test-structure',
      title: 'Writing good tests',
      level: 1,
      tags: ['aaa', 'naming', 'test quality'],
      summary: 'A good test checks one behaviour through the public API, reads as a specification, and fails only when that behaviour breaks. Arrange, Act, Assert keeps it readable.',
      points: [
        'Name tests after behaviour: `Withdraw_more_than_balance_is_rejected`, not `TestWithdraw2`.',
        'One reason to fail per test; several asserts are fine if they check one outcome.',
        'Test behaviour, not implementation: asserting on private calls makes refactoring painful.',
        'Tests must be deterministic: no real clock, random seeds, shared static state or test ordering.',
        'The test pyramid: many fast unit tests, fewer integration tests, few end-to-end tests. Use integration tests where the risk lives (queries, serialization, wiring).'
      ],
      code: [{ src: c`
public class AccountTests
{
    [Fact]
    public void Withdraw_more_than_balance_is_rejected_and_balance_is_unchanged()
    {
        // Arrange
        var account = new Account(openingBalance: 50m);

        // Act
        var result = account.Withdraw(80m);

        // Assert
        Assert.False(result.IsSuccess);
        Assert.Equal("Insufficient funds", result.Error);
        Assert.Equal(50m, account.Balance);
    }
}
` }],
      tip: 'Coverage tells you what code ran, not whether behaviour is checked. Write tests from the business rules and acceptance criteria, then look at coverage for gaps.',
      qa: [['Why test behaviour rather than implementation details?', 'Behaviour tests survive refactoring and fail only when something users care about breaks; implementation-detail tests break on harmless changes and give false alarms.']],
      related: ['tdd', 'unit-testing-xunit', 'mocking']
    },
    {
      id: 'mocking',
      title: 'Test doubles and mocking',
      level: 2,
      tags: ['nsubstitute', 'moq', 'fakes', 'stubs'],
      summary: 'Test doubles replace slow or uncontrollable collaborators. **Stubs** return canned data, **mocks** verify interactions, **fakes** are simple working implementations (an in-memory repository).',
      points: [
        'Mock only what you own and what crosses a boundary: IO, time, randomness, external services.',
        'Over-mocking couples tests to implementation; prefer fakes or real objects for pure logic.',
        'NSubstitute has a terse syntax; Moq is widely used too (many teams moved after its 2023 SponsorLink controversy).',
        'Verify outcomes (state) first; verify interactions only when the interaction is the behaviour (an email was sent).',
        'Use `FakeTimeProvider`, `FakeLogger` and `TestServer` from Microsoft packages before writing your own.'
      ],
      code: [{ name: 'NSubstitute', src: c`
public class CheckoutTests
{
    private readonly IPaymentGateway _payments = Substitute.For<IPaymentGateway>();
    private readonly IEmailSender _email = Substitute.For<IEmailSender>();
    private readonly InMemoryOrderRepository _orders = new();          // a fake

    [Fact]
    public async Task Successful_payment_confirms_order_and_emails_customer()
    {
        _payments.ChargeAsync(Arg.Any<decimal>(), Arg.Any<CancellationToken>())
                 .Returns(PaymentResult.Success("tx-1"));               // stub
        var sut = new CheckoutService(_payments, _email, _orders);

        var order = await sut.CheckoutAsync(new Cart("ana@example.com", total: 42m), default);

        Assert.Equal(OrderStatus.Confirmed, _orders.Get(order.Id).Status);   // state
        await _email.Received(1).SendAsync("ana@example.com",                  // interaction
            Arg.Is<string>(s => s.Contains("confirmed")), Arg.Any<CancellationToken>());
    }
}
` }, { name: 'Moq', src: c`
var payments = new Mock<IPaymentGateway>();
payments.Setup(p => p.ChargeAsync(It.IsAny<decimal>(), It.IsAny<CancellationToken>()))
        .ReturnsAsync(PaymentResult.Success("tx-1"));

var email = new Mock<IEmailSender>();
var sut = new CheckoutService(payments.Object, email.Object, new InMemoryOrderRepository());
await sut.CheckoutAsync(cart, default);

email.Verify(e => e.SendAsync("ana@example.com", It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Once);
` }],
      qa: [['What is the difference between a stub and a mock?', 'A stub provides canned answers so the code under test can run; a mock records calls so the test can verify that an expected interaction happened.']],
      related: ['test-structure', 'testing-time', 'interfaces', 'dip']
    },
    {
      id: 'assertions',
      title: 'Assertion libraries',
      level: 1,
      tags: ['shouldly', 'fluentassertions', 'assertions'],
      summary: 'Fluent assertion libraries make tests read like sentences and give richer failure messages, especially for collections and object graphs.',
      points: [
        '**FluentAssertions** v8+ requires a paid license for commercial use (since January 2025); v7 remains Apache 2.0.',
        '**AwesomeAssertions** is a community fork of FluentAssertions v7 with the same API and an open license.',
        '**Shouldly** is free with concise syntax (`x.ShouldBe(5)`).',
        'Built-in `Assert` is fine; consistency within a codebase matters more than the choice.',
        '`BeEquivalentTo` and `ShouldBeEquivalentTo` compare object graphs structurally, ideal for DTOs.'
      ],
      code: [{ name: 'Shouldly', src: c`
order.Status.ShouldBe(OrderStatus.Confirmed);
order.Lines.ShouldNotBeEmpty();
order.Lines.ShouldContain(l => l.Sku == "MUG-1");
order.Total.ShouldBeInRange(40m, 45m);
Should.Throw<InvalidOperationException>(() => order.Ship()).Message.ShouldContain("not paid");
` }, { name: 'AwesomeAssertions', src: c`
order.Status.Should().Be(OrderStatus.Confirmed);
order.Lines.Should().HaveCount(2).And.OnlyContain(l => l.Quantity > 0);
dto.Should().BeEquivalentTo(new { Id = order.Id, Total = 42m }, o => o.ExcludingMissingMembers());
var act = () => order.Ship();
act.Should().Throw<InvalidOperationException>().WithMessage("*not paid*");
` }],
      qa: [['What licensing change affected FluentAssertions?', 'Starting with version 8 (January 2025) it requires a paid license for commercial use; version 7 and the AwesomeAssertions fork remain open source.']],
      related: ['unit-testing-xunit', 'nuget']
    },
    {
      id: 'integration-tests',
      title: 'Integration tests with WebApplicationFactory',
      level: 2,
      tags: ['webapplicationfactory', 'integration', 'testserver'],
      summary: '`WebApplicationFactory<TEntryPoint>` boots your real ASP.NET Core app in memory with a test server. Tests send HTTP requests through the full pipeline: routing, model binding, filters, DI and serialization.',
      points: [
        'Reference `Microsoft.AspNetCore.Mvc.Testing`. ASP.NET Core 10 makes the top-level `Program` class public for you; before .NET 10, add `public partial class Program;` to `Program.cs`.',
        'Override services in `ConfigureWebHost` / `ConfigureTestServices`: swap the database, fake external APIs.',
        'Use a real database engine (via Testcontainers) rather than the EF in-memory provider, which behaves differently.',
        'Fake authentication with a test auth handler so you can test authorization rules.',
        'Reset data between tests (Respawn, transactions or a fresh database per class).'
      ],
      code: [{ src: c`
public sealed class ApiFactory : WebApplicationFactory<Program>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.ConfigureTestServices(services =>
        {
            services.RemoveAll<IPaymentGateway>();
            services.AddSingleton<IPaymentGateway, FakePaymentGateway>();
        });
    }
}

public sealed class OrdersApiTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private readonly HttpClient _client = factory.CreateClient();

    [Fact]
    public async Task Creating_an_order_returns_201_with_location()
    {
        var response = await _client.PostAsJsonAsync("/orders", new { customerId = "c-1", lines = new[] { new { sku = "MUG", qty = 1 } } });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.NotNull(response.Headers.Location);
        var body = await response.Content.ReadFromJsonAsync<OrderDto>();
        Assert.Equal("c-1", body!.CustomerId);
    }

    [Fact]
    public async Task Invalid_order_returns_problem_details()
    {
        var response = await _client.PostAsJsonAsync("/orders", new { customerId = "" });
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }
}
` }],
      qa: [['Why avoid the EF Core in-memory provider for integration tests?', 'It is not a relational database: it ignores constraints, transactions and SQL translation, so tests can pass while real queries fail.']],
      related: ['testcontainers', 'test-structure', 'minimal-apis']
    },
    {
      id: 'testcontainers',
      title: 'Testcontainers',
      level: 2,
      tags: ['testcontainers', 'docker', 'integration'],
      summary: 'Testcontainers starts real dependencies (PostgreSQL, SQL Server, Redis, RabbitMQ, Kafka) in throwaway Docker containers from test code, so integration tests run against the same engines as production.',
      points: [
        'Modules exist for common services: `Testcontainers.PostgreSql`, `Testcontainers.MsSql`, `Testcontainers.Redis` and more.',
        'Start containers once per test class or collection with `IAsyncLifetime` to keep tests fast.',
        'Combine with `WebApplicationFactory` by injecting the container connection string.',
        'Requires Docker (or a compatible runtime) on the developer machine and CI agent.'
      ],
      code: [{ src: c`
public sealed class PostgresApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    private readonly PostgreSqlContainer _db = new PostgreSqlBuilder()
        .WithImage("postgres:17-alpine")
        .Build();

    public async ValueTask InitializeAsync()
    {
        await _db.StartAsync();
        using var scope = Services.CreateScope();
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
` }],
      qa: [['What is the main benefit of Testcontainers over mocks or in-memory databases?', 'Tests run against the real database engine and version, so SQL translation, constraints and transactions behave exactly as in production.']],
      related: ['integration-tests', 'docker']
    },
    {
      id: 'test-data',
      title: 'Test data builders',
      level: 2,
      tags: ['bogus', 'autofixture', 'builders'],
      summary: 'Readable tests show only the data that matters to the behaviour. Builders, Bogus and AutoFixture fill in the rest.',
      points: [
        'The **Test Data Builder** pattern gives valid defaults and fluent overrides: `new OrderBuilder().WithTotal(0).Build()`.',
        '**Bogus** generates realistic fake data (names, emails, addresses) with seeds for reproducibility.',
        '**AutoFixture** creates anonymous objects automatically; it pairs well with `[AutoData]` theories.',
        'Use a fixed seed so failures can be reproduced.'
      ],
      code: [{ src: c`
public sealed class OrderBuilder
{
    private string _customer = "c-1";
    private readonly List<OrderLine> _lines = [new("MUG", 1, 10m)];
    private OrderStatus _status = OrderStatus.Pending;

    public OrderBuilder ForCustomer(string id) { _customer = id; return this; }
    public OrderBuilder WithLine(string sku, int qty, decimal price) { _lines.Add(new(sku, qty, price)); return this; }
    public OrderBuilder Paid() { _status = OrderStatus.Paid; return this; }
    public Order Build() => new(_customer, _lines, _status);
}

var order = new OrderBuilder().Paid().WithLine("PEN", 3, 2m).Build();

// Bogus
var customers = new Faker<Customer>()
    .UseSeed(42)
    .RuleFor(c => c.Name, f => f.Name.FullName())
    .RuleFor(c => c.Email, (f, c) => f.Internet.Email(c.Name))
    .Generate(100);
` }],
      qa: [['What problem does the Test Data Builder pattern solve?', 'It removes noisy setup from tests: every object starts valid by default, and each test overrides only the fields relevant to its behaviour.']],
      related: ['builder', 'test-structure']
    },
    {
      id: 'snapshot-testing',
      title: 'Snapshot testing with Verify',
      level: 2,
      tags: ['verify', 'snapshot', 'approval'],
      summary: 'Snapshot (approval) testing serializes a result to a file and compares future runs against the approved version. It suits large outputs: API responses, generated code, emails, HTML.',
      points: [
        'The first run creates a `.received` file; approve it to become `.verified` and commit it.',
        'Verify scrubs volatile values (GUIDs, dates) automatically so snapshots stay stable.',
        'Review snapshot diffs carefully; approving blindly turns tests into change detectors.',
        'Combine with source generator tests to snapshot generated code.'
      ],
      code: [{ src: c`
using static VerifyXunit.Verifier;

public class InvoiceTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    [Fact]
    public Task Invoice_document_is_rendered_correctly()
    {
        var invoice = InvoiceRenderer.Render(new OrderBuilder().Paid().Build());
        return Verify(invoice);                     // compares with InvoiceTests.Invoice_document_is_rendered_correctly.verified.txt
    }

    [Fact]
    public async Task Get_order_response_shape()
    {
        var response = await factory.CreateClient().GetAsync("/orders/123");
        await Verify(response);                     // status, headers and body, with GUIDs and dates scrubbed
    }
}
` }],
      qa: [['When is snapshot testing a poor fit?', 'When outputs change often for legitimate reasons, or when the important behaviour is a few specific values that an explicit assertion states more clearly.']],
      related: ['integration-tests', 'source-generators']
    },
    {
      id: 'architecture-tests',
      title: 'Architecture tests',
      level: 3,
      tags: ['netarchtest', 'archunit', 'dependencies'],
      summary: 'Architecture tests turn dependency rules into failing tests: the domain must not reference infrastructure, handlers must be sealed, controllers must not use the DbContext directly.',
      points: [
        'NetArchTest.Rules and ArchUnitNET inspect compiled assemblies with a fluent API.',
        'Encode the rules from your architecture decisions so they cannot erode silently.',
        'Keep rules few and meaningful; each failure should point to a real design problem.',
        'Project references already prevent some violations; architecture tests cover what references cannot.'
      ],
      code: [{ src: c`
public class ArchitectureTests
{
    private static readonly Assembly Domain = typeof(Order).Assembly;
    private static readonly Assembly Application = typeof(PlaceOrderHandler).Assembly;

    [Fact]
    public void Domain_does_not_depend_on_infrastructure_or_ef()
    {
        var result = Types.InAssembly(Domain)
            .ShouldNot().HaveDependencyOnAny("Microsoft.EntityFrameworkCore", "Shop.Infrastructure")
            .GetResult();

        Assert.True(result.IsSuccessful, string.Join(", ", result.FailingTypeNames ?? []));
    }

    [Fact]
    public void Handlers_are_sealed_and_named_consistently()
    {
        var result = Types.InAssembly(Application)
            .That().ImplementInterface(typeof(ICommandHandler<>))
            .Should().BeSealed().And().HaveNameEndingWith("Handler")
            .GetResult();

        Assert.True(result.IsSuccessful);
    }
}
` }],
      qa: [['What kind of rule is a good fit for an architecture test?', 'A dependency or convention rule from the architecture, such as the domain layer not referencing infrastructure, that would otherwise erode unnoticed.']],
      related: ['clean-architecture', 'layered-architecture']
    },
    {
      id: 'mutation-testing',
      title: 'Mutation testing',
      level: 3,
      tags: ['stryker', 'mutation', 'test quality'],
      summary: 'Mutation testing measures test quality: Stryker.NET makes small changes to your code (`>` to `>=`, `&&` to `||`) and reruns the tests. Surviving mutants reveal behaviour no test checks.',
      points: [
        'Mutation score = killed mutants / total mutants. It is far more honest than line coverage.',
        'Run it on core domain logic, not the whole solution; it is slow.',
        'A surviving mutant either exposes a missing test or dead/equivalent code.',
        'Run incrementally in CI on changed files with `--since`.'
      ],
      code: [{ name: 'Terminal', lang: 'sh', src: c`
dotnet tool install -g dotnet-stryker
cd tests/Shop.Domain.Tests
dotnet stryker --project Shop.Domain.csproj --reporter html --reporter progress
dotnet stryker --since:main     # only mutate code changed since main
` }, { name: 'Example.cs', src: c`
public bool IsEligibleForFreeShipping(decimal total) => total >= 100m;

// Stryker mutant: total > 100m
// If no test checks exactly 100m, the mutant survives, revealing a missing boundary test:
[Fact]
public void Exactly_100_gets_free_shipping() => Assert.True(_sut.IsEligibleForFreeShipping(100m));
` }],
      qa: [['What does a surviving mutant tell you?', 'That the tests still pass after a behaviour change, so some behaviour (often a boundary or condition) is not actually checked by any test.']],
      related: ['code-coverage', 'test-structure']
    },
    {
      id: 'benchmarking',
      title: 'Benchmarking with BenchmarkDotNet',
      level: 3,
      tags: ['benchmarkdotnet', 'performance', 'measurement'],
      summary: 'BenchmarkDotNet runs micro-benchmarks properly: warm-up, many iterations, statistics, and isolation from JIT and GC noise. Never benchmark with a `Stopwatch` loop.',
      points: [
        'Always run in Release, without the debugger: `dotnet run -c Release`.',
        '`[MemoryDiagnoser]` reports allocations per operation, often more important than time.',
        'Use `[Params]` for input sizes and `[Baseline = true]` to compare alternatives.',
        'Return results or use `Consumer` to stop the JIT from eliminating dead code.',
        'Micro-benchmarks answer narrow questions; confirm wins with profiling in the real app.'
      ],
      code: [{ src: c`
BenchmarkRunner.Run<StringJoinBenchmarks>();

[MemoryDiagnoser]
public class StringJoinBenchmarks
{
    private string[] _words = [];

    [Params(10, 1_000)]
    public int Count;

    [GlobalSetup]
    public void Setup() => _words = Enumerable.Range(0, Count).Select(i => $"w{i}").ToArray();

    [Benchmark(Baseline = true)]
    public string Concat()
    {
        var s = "";
        foreach (var w in _words) s += w + ",";
        return s;
    }

    [Benchmark]
    public string Builder()
    {
        var sb = new StringBuilder();
        foreach (var w in _words) sb.Append(w).Append(',');
        return sb.ToString();
    }

    [Benchmark]
    public string Join() => string.Join(',', _words);
}
` }],
      qa: [['Why must benchmarks run in Release mode?', 'Debug builds disable JIT optimisations, so timings do not reflect production code and comparisons can be misleading.']],
      related: ['performance-mindset', 'diagnostics-tools', 'boxing-allocations']
    },
    {
      id: 'tdd',
      title: 'Test-driven development',
      level: 2,
      tags: ['tdd', 'red green refactor'],
      summary: 'TDD is a loop: write a failing test for the next small behaviour (red), write the minimum code to pass (green), then improve the design with tests as a safety net (refactor).',
      points: [
        'Watch the test fail first, for the expected reason. A test that never failed may not test anything.',
        'Take small steps; each test adds one behaviour from the requirements.',
        'Refactor only on green, both production and test code.',
        'TDD shapes design: code written to be tested first tends to have clear inputs, outputs and dependencies.',
        'Outside-in TDD starts from an acceptance test and drives inner units from it.'
      ],
      code: [{ name: '1-Red.cs', src: c`
[Fact]
public void Gold_customers_get_ten_percent_off()
{
    var pricing = new Pricing();
    Assert.Equal(90m, pricing.PriceFor(100m, CustomerTier.Gold));
}
// Fails: Pricing.PriceFor does not exist (compile error counts as red)
` }, { name: '2-Green.cs', src: c`
public class Pricing
{
    public decimal PriceFor(decimal listPrice, CustomerTier tier) =>
        tier == CustomerTier.Gold ? listPrice * 0.9m : listPrice;
}
` }, { name: '3-Refactor.cs', src: c`
public class Pricing
{
    private static readonly Dictionary<CustomerTier, decimal> Discounts = new()
    {
        [CustomerTier.Gold] = 0.10m,
        [CustomerTier.Silver] = 0.05m      // added by the next red test
    };

    public decimal PriceFor(decimal listPrice, CustomerTier tier) =>
        listPrice * (1 - Discounts.GetValueOrDefault(tier));
}
` }],
      qa: [['Why should you see a new test fail before making it pass?', 'It proves the test can detect the missing behaviour and fails for the expected reason; a test that passes immediately may be testing nothing.']],
      related: ['test-structure', 'unit-testing-xunit', 'code-smells']
    },
    {
      id: 'testing-time',
      title: 'Testing code that depends on time',
      level: 2,
      tags: ['timeprovider', 'faketimeprovider', 'determinism'],
      summary: 'Code that calls `DateTime.Now` or `Task.Delay` directly is hard to test. Inject `TimeProvider` and use `FakeTimeProvider` to set and advance time instantly in tests.',
      points: [
        '`FakeTimeProvider` lives in `Microsoft.Extensions.TimeProvider.Testing`.',
        '`SetUtcNow` sets the clock; `Advance` moves it and fires due timers and delays.',
        'Works with `PeriodicTimer`, `Task.Delay(..., timeProvider)` and `CancellationTokenSource(delay, timeProvider)`.',
        'The same approach applies to randomness (inject `Random` or a seed) and GUIDs.'
      ],
      code: [{ src: c`
public sealed class TrialPolicy(TimeProvider time)
{
    public bool IsExpired(DateTimeOffset startedAt) => time.GetUtcNow() >= startedAt.AddDays(14);
}

public class TrialPolicyTests
{
    private readonly FakeTimeProvider _time = new(new DateTimeOffset(2026, 1, 1, 0, 0, 0, TimeSpan.Zero));

    [Fact]
    public void Trial_expires_after_fourteen_days()
    {
        var policy = new TrialPolicy(_time);
        var started = _time.GetUtcNow();

        _time.Advance(TimeSpan.FromDays(13));
        Assert.False(policy.IsExpired(started));

        _time.Advance(TimeSpan.FromDays(1));
        Assert.True(policy.IsExpired(started));
    }
}
` }],
      qa: [['How do you test a method that waits 30 seconds with Task.Delay without the test taking 30 seconds?', 'Pass a TimeProvider to Task.Delay and use FakeTimeProvider in the test, advancing it by 30 seconds to complete the delay instantly.']],
      related: ['timers', 'dates-times', 'mocking']
    },
    {
      id: 'code-coverage',
      title: 'Code coverage',
      level: 1,
      tags: ['coverage', 'coverlet', 'reportgenerator'],
      summary: 'Coverage shows which lines and branches ran during tests. Use it to find untested areas, not as a target: 100% coverage with weak assertions proves little.',
      points: [
        '`dotnet test --collect:"XPlat Code Coverage"` uses the coverlet collector and writes Cobertura XML.',
        'ReportGenerator turns coverage files into HTML reports.',
        'Branch coverage is more telling than line coverage.',
        'Exclude generated code and the composition root with `[ExcludeFromCodeCoverage]` or settings.',
        'Pair coverage with mutation testing to judge whether covered code is truly tested.'
      ],
      code: [{ name: 'Terminal', lang: 'sh', src: c`
dotnet test --collect:"XPlat Code Coverage" --results-directory ./coverage

dotnet tool install -g dotnet-reportgenerator-globaltool
reportgenerator -reports:"coverage/**/coverage.cobertura.xml" -targetdir:"coverage/report" -reporttypes:Html
` }],
      qa: [['Why is high code coverage not proof of good tests?', 'Coverage only shows code executed; tests can run code without asserting its behaviour, so bugs survive. Mutation testing measures whether behaviour is actually checked.']],
      related: ['mutation-testing', 'github-actions']
    }
  ]
});
