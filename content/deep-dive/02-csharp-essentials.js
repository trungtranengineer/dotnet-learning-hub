DN.deepDive({
  'program-structure': {
    details: [
      "A C# program is a set of source files compiled together into one assembly. Every executable needs an entry point. Traditionally that was a `static void Main(string[] args)` method inside a class; since C# 9 you can write **top-level statements** instead, and the compiler generates the class and `Main` for you. The generated method can be `async`, can return an `int` exit code, and sees the command-line arguments as `args`.",
      "### Files, namespaces and types",
      "Each file usually contains one public type named like the file (`Order.cs` holds `Order`). Namespaces group related types and mirror folders by convention. A **file-scoped namespace** (`namespace Shop.Orders;`) applies to the whole file and saves one level of indentation. Top-level statements must come before any type declarations in their file, and only one file per project may contain them.",
      "### Usings",
      "A `using` directive imports a namespace so you can write `List<T>` instead of `System.Collections.Generic.List<T>`. A `global using` does that for every file in the project, and the SDK's **implicit usings** add the namespaces almost every project needs. `using static` imports a type's static members, and `using Alias = Some.Type;` creates a short name, which helps when two libraries both define a type with the same name.",
      "### How the pieces combine at build time",
      "MSBuild collects every `.cs` file under the project folder plus generated files (implicit usings, assembly attributes, source generator output) and hands them to the compiler in one go. Order of files does not matter: all types are visible to each other, which is why you can split a class across files with `partial`."
    ],
    examples: [
      c`
// Program.cs of a price-import tool. The compiler wraps this in a generated Main.
if (args.Length == 0)
{
    Console.Error.WriteLine("usage: price-import <file.csv>");
    return 1;                                   // exit code checked by the CI script
}

var lines = await PriceFile.ReadAsync(args[0]);
Console.WriteLine($"Imported {lines.Count} prices");
return 0;

// Type declarations come after the top-level statements
static class PriceFile
{
    public static async Task<List<string>> ReadAsync(string path) =>
        [.. (await File.ReadAllLinesAsync(path)).Skip(1)];   // skip the header
}
`,
      c`
// Before: block-scoped namespace, everything indented one level
namespace Shop.Orders
{
    public sealed class OrderNumberGenerator { }
}

// After (C# 10): one line at the top applies to the whole file
namespace Shop.Orders;

public sealed class OrderNumberGenerator(TimeProvider clock)
{
    private int _sequence;

    public string Next() =>
        $"ORD-{clock.GetUtcNow():yyyyMMdd}-{Interlocked.Increment(ref _sequence):D5}";
}
`,
      { name: 'GlobalUsings.cs', src: c`
// Written once in Shop.Api, visible in every file of the project
global using System.Text.Json;
global using Microsoft.EntityFrameworkCore;
global using Shop.Domain.Orders;
global using static Shop.Domain.Guard;      // call Guard.NotEmpty(...) as NotEmpty(...)
global using Money = System.Decimal;        // an alias usable everywhere
` },
      { lang: 'xml', src: c`
<PropertyGroup>
  <ImplicitUsings>enable</ImplicitUsings>
</PropertyGroup>
<ItemGroup>
  <Using Include="Shop.Domain" />            <!-- add your own -->
  <Using Remove="System.Net.Http" />         <!-- or drop one from the default list -->
</ItemGroup>

<!-- The SDK generates obj/Debug/net10.0/Shop.Api.GlobalUsings.g.cs:
     global using global::System;
     global using global::System.Collections.Generic;
     global using global::System.Linq;
     global using global::System.Threading.Tasks;
     global using global::Microsoft.AspNetCore.Builder;   (web SDK) ... -->
` }
    ]
  },

  'types-variables': {
    details: [
      "C# is statically typed: every variable, field and expression has a type known at compile time, and the compiler refuses operations the type does not support. The built-in keywords are aliases for .NET types: `int` is `System.Int32`, `string` is `System.String`, `decimal` is `System.Decimal`. That is why `int.Parse` and `Int32.Parse` are the same method.",
      "### var is still static typing",
      "`var total = 0m;` declares a `decimal`; the compiler infers the type from the right-hand side and it can never change. Use `var` when the type is obvious from the expression (`new`, a cast, a well-named method), and spell the type when it helps the reader. Target-typed `new()` is the mirror image: the type is written on the left and omitted on the right.",
      "### Picking numeric types",
      "Use `int` for counts and quantities, `long` for identifiers and counters that can exceed about 2.1 billion, `decimal` for money and anything that must add up exactly in base 10, and `double` for measurements, scientific values and statistics, where speed matters more than exact decimal digits. `float`, `short` and `byte` mostly appear in graphics, interop, binary formats and memory-sensitive arrays. Digit separators (`1_000_000`) make large literals readable, and suffixes pick the literal type: `m` for decimal, `L` for long, `f` for float.",
      "### Constants, conversions and overflow",
      "A `const` is substituted into the calling code at compile time; a `readonly` field is a normal field that can be assigned only during construction. Conversions that cannot lose information are implicit; narrowing conversions require a cast and may truncate. Integer arithmetic wraps around silently unless you are in a `checked` context, so decide deliberately where overflow should be an error."
    ],
    examples: [
      c`
int     quantity    = 3;                   // 32-bit, up to about 2.1 billion
long    orderNumber = 20261208_000042;     // 64-bit: ids that outgrow int
byte    vatPercent  = 21;                  // 0..255
double  distanceKm  = 12.75;               // fast floating point, for measurements
float   sensorTemp  = 4.5f;                // half the size of double
decimal unitPrice   = 18.90m;              // exact base-10: money

Console.WriteLine(int.MaxValue);           // 2147483647
Console.WriteLine(sizeof(decimal));        // 16 (bytes)
`,
      c`
double d = 0.1 + 0.2;
Console.WriteLine(d == 0.3);       // False
Console.WriteLine(d);              // 0.30000000000000004

decimal m = 0.1m + 0.2m;
Console.WriteLine(m == 0.3m);      // True

// Three items at 19.99 with 21% VAT
decimal net = 3 * 19.99m;                                   // 59.97
decimal vat = Math.Round(net * 0.21m, 2, MidpointRounding.ToEven);   // 12.59
Console.WriteLine($"{net + vat:F2}");                       // 72.56
`,
      c`
public sealed class CheckoutLimits(IClock clock)
{
    // const: compile-time value, copied into every caller's IL
    public const int MaxItemsPerOrder = 100;

    // static readonly: a run-time value (TimeSpan cannot be const)
    public static readonly TimeSpan PaymentTimeout = TimeSpan.FromSeconds(30);

    // readonly instance field: assigned once, here or in a constructor
    private readonly DateTimeOffset _createdAt = clock.UtcNow;
}
// If a library changes a public const, apps compiled against the old value
// keep the old number until rebuilt. Prefer static readonly for public values.
`,
      c`
int itemsSold = 1_250_000;
long lifetimeSold = itemsSold;            // implicit widening: always safe

double averageBasket = 37.8;
int truncated = (int)averageBasket;       // explicit cast: 37 (truncates)
int rounded = (int)Math.Round(averageBasket);   // 38

long bigId = 5_000_000_000;
int wrong = (int)bigId;                   // compiles; silently becomes 705032704
int safe = checked((int)bigId);           // OverflowException instead
`,
      c`
int stock = int.MaxValue;
stock++;
Console.WriteLine(stock);                 // -2147483648: wrapped, no error

static int AddLoyaltyPoints(int balance, IEnumerable<int> awards)
{
    foreach (var points in awards)
        balance = checked(balance + points);   // throws instead of going negative
    return balance;
}
// Project-wide: <CheckForOverflowUnderflow>true</CheckForOverflowUnderflow>
`
    ]
  },

  'operators-expressions': {
    details: [
      "Most C# code is expressions: values combined with operators. Beyond arithmetic and comparison, a handful of operators come up in almost every file because they make null handling, conditionals and slicing concise.",
      "### Null operators",
      "The null-coalescing operator `??` supplies a fallback when the left side is null, and `??=` assigns only when the target is null, which is handy for lazy initialisation. The null-conditional operators `?.` and `?[]` short-circuit: if the receiver is null, the whole chain evaluates to null instead of throwing. From C# 14 they can also appear on the left of an assignment, so `customer?.LastSeen = now` assigns only when `customer` is not null. `?? throw` turns a missing value into an exception in one line.",
      "### Indices and ranges",
      "`^1` means 'one from the end', so `items[^1]` is the last element. A range `a..b` includes `a` and excludes `b`; either end may be omitted. Ranges work on arrays, strings, spans and any type with a `Slice` method or a suitable indexer. On arrays and strings a range creates a copy; on a span it is a free view, which matters on hot paths.",
      "### Type tests and names",
      "`is` checks a type or a full pattern and can declare a variable at the same time (`if (x is Order o)`). `as` casts reference types and returns null on failure; prefer `is` with a pattern in new code. `nameof` produces the name of a variable, member or type as a string at compile time, so renaming the symbol updates the string too, which keeps argument exceptions, logging and `INotifyPropertyChanged` correct."
    ],
    examples: [
      c`
string displayName = customer.Nickname ?? customer.FullName ?? "Guest";
int pageSize = request.PageSize ?? 20;           // int? -> int with a default

// ??= : create on first use
order.Tags ??= [];
order.Tags.Add("gift");

// ?? throw : fail fast with a clear message
var connectionString = config.GetConnectionString("Shop")
    ?? throw new InvalidOperationException("ConnectionStrings:Shop is missing");
`,
      c`
string? city = order.Customer?.Address?.City;   // null if any link is null
int? lineCount = order.Lines?.Count;
order.Shipped?.Invoke(order);                    // raise only if someone subscribed

// C# 14: null-conditional assignment
order.Customer?.LastOrderAt = DateTimeOffset.UtcNow;   // skipped when Customer is null
priceOverrides?["BEANS-1KG"] = 16.50m;
`,
      c`
string label = stock > 0 ? "In stock" : "Sold out";
decimal shipping = subtotal >= 50m ? 0m : 4.95m;

// Target typing (C# 9): branches only need to convert to the declared type
IDiscount discount = customer.IsVip ? new VipDiscount() : new NoDiscount();

// Chained ternaries get unreadable quickly; a switch expression scales better
`,
      c`
string[] timeline = ["Created", "Paid", "Packed", "Shipped", "Delivered"];

Console.WriteLine(timeline[^1]);                       // Delivered
Console.WriteLine(string.Join(", ", timeline[1..3]));  // Paid, Packed
Console.WriteLine(string.Join(", ", timeline[^2..]));  // Shipped, Delivered

string iban = "NL91ABNA0417164300";
string masked = new string('*', iban.Length - 4) + iban[^4..];   // **************4300
string bankCode = iban[4..8];                                    // ABNA
`,
      c`
if (ex is HttpRequestException { StatusCode: HttpStatusCode.TooManyRequests })
    await Task.Delay(TimeSpan.FromSeconds(5), ct);

var asyncDisposable = service as IAsyncDisposable;   // null if not implemented
if (asyncDisposable is not null) await asyncDisposable.DisposeAsync();

if (quantity <= 0)
    throw new ArgumentOutOfRangeException(nameof(quantity), "Must be at least 1");

logger.LogInformation("{Step} done in {Ms} ms", nameof(ReserveStockAsync), ms);
`
    ]
  },

  'control-flow': {
    details: [
      "C# has the usual structured control flow: `if`/`else`, `switch`, `while`, `do`/`while`, `for`, `foreach`, plus `break`, `continue`, `return`, `throw` and (rarely) `goto`. What is worth knowing is how they interact with the type system and with collections.",
      "### foreach is pattern based",
      "`foreach` does not require `IEnumerable<T>`. The compiler looks for a `GetEnumerator()` method whose result has `MoveNext()` and `Current`. That is how `List<T>`, `Span<T>` and `Dictionary` provide struct enumerators that allocate nothing, and how you can make your own types iterable. `await foreach` does the same for asynchronous streams (`IAsyncEnumerable<T>`).",
      "### Keeping the happy path flat",
      "Deeply nested `if` blocks make it hard to see what a method actually does. **Guard clauses** check preconditions at the top and return or throw immediately, so the main logic reads top to bottom with no indentation. The same idea applies to loops: `continue` early for items you skip.",
      "### Collections and mutation",
      "A `List<T>` enumerator remembers the list's version number and throws `InvalidOperationException` if the list changes during enumeration. That protects you from skipping or repeating elements. To remove items, use `RemoveAll` with a predicate, iterate backwards with an index, or build a new list. Concurrent collections such as `ConcurrentDictionary` allow mutation during enumeration but give no snapshot guarantee."
    ],
    examples: [
      c`
// Any type with GetEnumerator() works with foreach; no interface needed
var holidayWeek = new DateRange(new(2026, 12, 22), new(2026, 12, 27));
foreach (DateOnly day in holidayWeek)
{
    bool weekend = day.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday;
    Console.WriteLine($"{day:ddd dd MMM}: {(weekend ? "closed" : "open")}");
}

public sealed class DateRange(DateOnly from, DateOnly to)
{
    public Enumerator GetEnumerator() => new(from, to);

    public struct Enumerator(DateOnly from, DateOnly to)   // a struct: no allocation
    {
        private DateOnly _current = from.AddDays(-1);
        public readonly DateOnly Current => _current;
        public bool MoveNext() => (_current = _current.AddDays(1)) <= to;
    }
}
`,
      c`
// Supplier stock feed: "#" lines are comments, "END" marks the end of data
foreach (var line in File.ReadLines("stock-feed.csv"))
{
    if (line.StartsWith('#')) continue;      // skip to the next line
    if (line == "END") break;                // stop reading entirely

    var parts = line.Split(';');
    await inventory.SetStockAsync(parts[0], int.Parse(parts[1]), ct);
}
`,
      c`
public Result Ship(Order? order)
{
    if (order is null) return Result.Fail("Order not found");
    if (order.Status != OrderStatus.Paid) return Result.Fail("Only paid orders ship");
    if (order.Lines.Count == 0) return Result.Fail("Order has no lines");

    // The happy path, not nested inside three ifs
    var label = _carrier.CreateLabel(order.ShippingAddress, order.TotalWeightKg);
    order.MarkShipped(label.TrackingNumber);
    return Result.Ok();
}
`,
      c`
List<CartItem> items = cart.Items;

// foreach (var item in items) if (item.Quantity == 0) items.Remove(item);
// InvalidOperationException: Collection was modified; enumeration operation may not execute.

items.RemoveAll(i => i.Quantity == 0);          // simplest

for (int i = items.Count - 1; i >= 0; i--)      // backwards: removals do not shift what is left
    if (items[i].ReservedUntil < now) items.RemoveAt(i);

foreach (var item in items.ToList())            // iterate a copy, change the original
    if (!catalog.IsAvailable(item.Sku)) items.Remove(item);
`
    ]
  },

  'switch-expressions': {
    details: [
      "The `switch` expression (C# 8) evaluates its input against a list of arms and produces the value of the first arm whose pattern matches. Unlike the older `switch` statement there is no `case`, no `break` and no fall-through, and the whole thing is an expression, so it can be returned, assigned or used as an argument.",
      "### Patterns are the real power",
      "Each arm uses a **pattern**. Constant patterns compare with a value; type patterns test the runtime type and optionally bind a variable; relational patterns (`< 0`, `>= 100`) compare numbers, dates and other comparable values; property patterns look inside an object; positional patterns deconstruct records and tuples; and `and`, `or`, `not` combine any of them. A `when` clause adds an arbitrary condition when no pattern can express it.",
      "### Order and completeness",
      "Arms are tested top to bottom, so put specific cases before general ones; the compiler reports an error if an arm can never be reached because an earlier one already covers it. If no arm matches at run time, a `SwitchExpressionException` is thrown, and at compile time the compiler warns when it can prove that some input is unhandled. Handling every enum member explicitly (instead of a catch-all `_`) means that adding a new member later produces a warning everywhere it needs attention.",
      "### When to use it",
      "Switch expressions shine for mapping: status to label, input to price, message type to handler, HTTP status to result. They also replace many small polymorphic class hierarchies when the set of cases is closed. When an arm needs several statements, extract a method or use a switch statement instead."
    ],
    examples: [
      c`
string StatusText(OrderStatus status) => status switch
{
    OrderStatus.Pending   => "Waiting for payment",
    OrderStatus.Paid      => "Preparing your order",
    OrderStatus.Shipped   => "On its way",
    OrderStatus.Delivered => "Delivered",
    _                     => "Unknown status"      // discard: anything else
};
`,
      c`
decimal ProcessingFee(Payment p) => p switch
{
    CardPayment { Amount: < 1m }     => 0m,        // tiny charges: fee waived
    CardPayment card                 => card.Amount * 0.029m + 0.30m,
    BankTransfer t when t.IsSepa     => 0.20m,
    BankTransfer                     => 4.00m,
    GiftCard or StoreCredit          => 0m,
    null                             => throw new ArgumentNullException(nameof(p)),
    _                                => throw new NotSupportedException(p.GetType().Name)
};
`,
      c`
bool CanCancel(Order order) => order switch
{
    { Status: OrderStatus.Pending or OrderStatus.Paid } => true,

    // extended property pattern (C# 10): reach into a nested object
    { Status: OrderStatus.Shipped, Carrier.SupportsRecall: true } => true,

    _ => false
};
`,
      c`
public enum Region { Europe, NorthAmerica, Asia }

decimal ShippingRate(Region region) => region switch
{
    Region.Europe       => 4.95m,
    Region.NorthAmerica => 7.50m,
};
// warning CS8509: The switch expression does not handle all possible values of its
// input type (it is not exhaustive). For example, the pattern 'Region.Asia' is not covered.
// At run time, Region.Asia would throw SwitchExpressionException.
`
    ]
  },

  'methods-parameters': {
    details: [
      "A method's parameters are local variables initialised from the caller's arguments. By default arguments are passed **by value**: the method gets a copy of the variable. For a value type that is a copy of the data; for a reference type it is a copy of the reference, so the method can mutate the object but cannot make the caller's variable point somewhere else.",
      "### Passing by reference",
      "`ref` passes the caller's variable itself, so assignments inside the method are visible outside; the caller must initialise it first. `out` is for extra results: the method must assign it before returning, and the caller can declare it inline (`out var value`). `in` passes a read-only reference, useful for large structs. `ref readonly` parameters (C# 12) make the intent explicit at the call site.",
      "### Flexible call sites",
      "Optional parameters provide defaults so callers can omit them; named arguments let callers write `retry: true` instead of a bare `true` that nobody can read. Be careful with optional parameters on public APIs: the default value is compiled into the caller, so changing it later does not affect already-compiled callers. `params` accepts a variable number of arguments; since C# 13 it works with spans and collection interfaces, not just arrays, which avoids allocations.",
      "### Shape of a good method",
      "Short methods that do one thing, with a name that says what they return or do, are easier to test and reuse. Expression-bodied members (`=>`) keep one-liners compact. Overloading lets the same operation accept different inputs, but keep overloads consistent: they should all do the same thing, with the simpler ones delegating to the most complete one."
    ],
    examples: [
      c`
// out: the TryParse pattern. The method must assign it.
if (decimal.TryParse(maxPriceText, CultureInfo.InvariantCulture, out var maxPrice))
    products = products.Where(p => p.Price <= maxPrice);

// ref: the caller's variable is updated in place. The caller must initialise it.
static void AddLoyaltyPoints(ref int balance, decimal orderTotal) =>
    balance += (int)Math.Floor(orderTotal);       // 1 point per whole euro

int points = 120;
AddLoyaltyPoints(ref points, 59.90m);
Console.WriteLine(points);                        // 179
`,
      c`
// C# 13: params with a span, so the call allocates no array
static decimal Sum(params ReadOnlySpan<decimal> amounts)
{
    decimal total = 0;
    foreach (var a in amounts) total += a;
    return total;
}
decimal subtotal = Sum(19.99m, 5.49m, 12.00m);

// params with a collection interface
static void AddTags(Product product, params IEnumerable<string> tags) =>
    product.Tags.UnionWith(tags);

AddTags(espresso, "coffee", "beans", "fair-trade");
`,
      c`
public interface IMailer
{
    Task SendAsync(string to, string subject, string body,
                   bool isHtml = true, int maxRetries = 3,
                   CancellationToken ct = default);
}

await mailer.SendAsync(customer.Email, "Your order has shipped", html);

// Named arguments: readable, and any order you like
await mailer.SendAsync(to: "ops@contoso.example", subject: "Stock alert",
                       body: text, isHtml: false, maxRetries: 0);
`,
      c`
public sealed class OrderLine(string sku, int quantity, decimal unitPrice)
{
    public decimal LineTotal => quantity * unitPrice;          // property
    public bool IsBulk() => quantity >= 10;                    // method
    public OrderLine WithQuantity(int q) => new(sku, q, unitPrice);
    public override string ToString() => $"{quantity} x {sku} @ {unitPrice:F2}";
}
`,
      c`
public sealed class PriceFormatter
{
    // The simple overloads delegate to the most complete one
    public string Format(decimal amount) => Format(amount, "EUR");
    public string Format(Money money) => Format(money.Amount, money.Currency);

    public string Format(decimal amount, string currency) =>
        string.Create(CultureInfo.InvariantCulture, $"{amount:N2} {currency}");
}

var f = new PriceFormatter();
Console.WriteLine(f.Format(1299.5m));                    // 1,299.50 EUR
Console.WriteLine(f.Format(new Money(15m, "USD")));      // 15.00 USD
`
    ]
  },

  'classes-objects': {
    details: [
      "A **class** is a blueprint for objects: it bundles data (fields and properties) with behaviour (methods) and controls access to both. Creating an object with `new` allocates it on the heap, runs field initialisers and then a constructor, and gives you a reference to it. Classes are reference types, so several variables can refer to the same object.",
      "### Encapsulation",
      "The point of a class is to protect its invariants. Keep fields private and expose behaviour that keeps the object valid: an `Order` should offer `AddLine` and `Cancel`, not a public `List<OrderLine>` and a settable `Status` that anyone can break. Properties give controlled access to data, and read-only views (`IReadOnlyList<T>`) let callers look without changing.",
      "### Constructors",
      "Constructors establish a valid initial state. They can chain to each other with `: this(...)` to avoid duplication and must call a base constructor with `: base(...)` when the base class has no parameterless one. **Primary constructors** (C# 12) declare parameters on the class itself; the parameters are in scope throughout the class body, which removes the boilerplate of assigning constructor parameters to fields, especially for dependency injection.",
      "### Instance versus static",
      "Instance members belong to each object; `static` members belong to the type and are shared by everyone. Static members suit pure helpers and type-level constants. Static mutable state is shared across all threads and requests, so treat it with the same care as a global variable. **Object initializers** set properties right after construction and pair naturally with `init` and `required` properties."
    ],
    examples: [
      c`
public sealed class ShoppingCart
{
    private readonly List<CartItem> _items = [];         // field: private state

    public IReadOnlyList<CartItem> Items => _items;       // property: read-only view
    public int ItemCount => _items.Sum(i => i.Quantity);

    public string? CouponCode
    {
        get;
        set => field = value?.Trim().ToUpperInvariant();  // logic on set (C# 14)
    }

    public void Add(string sku, int quantity, decimal price) =>
        _items.Add(new CartItem(sku, quantity, price));
}
`,
      c`
public class Address
{
    public Address(string line1, string city, string country)
    {
        Line1 = line1; City = city; Country = country;
    }

    // Chain to the main constructor with a default country
    public Address(string line1, string city) : this(line1, city, "NL") { }

    public string Line1 { get; }
    public string City { get; }
    public string Country { get; }
}

public sealed class BillingAddress : Address
{
    public BillingAddress(string line1, string city, string country, string vatNo)
        : base(line1, city, country) => VatNumber = vatNo;

    public string VatNumber { get; }
}
`,
      c`
public sealed class OrderService(
    IOrderRepository orders,
    IPaymentGateway payments,
    ILogger<OrderService> logger)
{
    public async Task PayAsync(int orderId, CancellationToken ct)
    {
        var order = await orders.GetAsync(orderId, ct);
        var result = await payments.ChargeAsync(order.Total, order.CardToken, ct);
        logger.LogInformation("Order {Id} paid: {Ok}", orderId, result.Succeeded);
    }
}
// The parameters are captured, not exposed as properties. They can be reassigned
// inside the class, so copy them to readonly fields if that matters to you.
`,
      c`
public static class VatRates                  // only static members; cannot be instantiated
{
    private static readonly Dictionary<string, decimal> Standard = new()
    {
        ["NL"] = 0.21m, ["DE"] = 0.19m, ["FR"] = 0.20m
    };

    public static decimal For(string country) =>
        Standard.GetValueOrDefault(country, 0.21m);
}

public sealed class Invoice
{
    private static int _issued;               // one counter shared by all invoices
    public Invoice() => Number = Interlocked.Increment(ref _issued);
    public int Number { get; }
}
`,
      c`
var order = new Order
{
    CustomerId = "cus_381",
    ShippingAddress = new Address("Damrak 1", "Amsterdam"),
    Lines =                                  // calls Lines.Add on the existing list
    {
        new OrderLine("BEANS-1KG", 2, 18.90m),
        new OrderLine("FILTER-100", 1, 4.50m)
    },
    Notes = "Leave at reception"
};
`
    ]
  },

  'properties': {
    details: [
      "A property looks like a field to callers but is really a pair of methods, `get_Name` and `set_Name`. That gives you a stable public shape while keeping the freedom to add validation, compute values or change storage later without breaking callers. Public fields lose that freedom, which is why .NET code exposes properties and keeps fields private.",
      "### Auto-properties and accessors",
      "An **auto-property** (`{ get; set; }`) asks the compiler to create a hidden backing field. Each accessor can have its own access level, so `{ get; private set; }` is publicly readable but only changeable inside the class. A get-only property can be set in the constructor; an `init` accessor can also be set in an object initializer, after which the property is frozen. This makes immutable objects pleasant to create.",
      "### Required members",
      "`required` (C# 11) tells the compiler that callers must set the property in every object initializer, so you get compile-time errors instead of half-initialised objects, without writing a constructor with many parameters. It is particularly useful for DTOs and options classes. A constructor marked `[SetsRequiredMembers]` tells the compiler that it sets them all.",
      "### Computed properties and the field keyword",
      "A property with only an expression-bodied getter has no storage at all: it is recalculated on every read, so it can never be out of date. Keep such getters cheap; anything expensive should be a method so callers know it costs something. C# 14's `field` keyword refers to the compiler-generated backing field inside an accessor, so you can add validation or normalisation to one accessor while keeping the other automatic."
    ],
    examples: [
      c`
public sealed class Product(DateTimeOffset createdAt)
{
    public int Id { get; init; }                     // set in an initializer, then frozen
    public string Name { get; set; } = "";           // read and write
    public DateTimeOffset CreatedAt { get; } = createdAt;   // get-only: set at construction
    public decimal Price { get; private set; }       // public read, private write

    public void Reprice(decimal newPrice) => Price = newPrice;
}

var grinder = new Product(DateTimeOffset.UtcNow) { Id = 7, Name = "Burr grinder" };
// grinder.Id = 8;
// error CS8852: Init-only property 'Product.Id' can only be assigned in an object initializer
`,
      c`
public sealed class CreateCustomerRequest
{
    public required string Email { get; init; }
    public required string Country { get; init; }
    public string? Phone { get; init; }
}

var ok = new CreateCustomerRequest { Email = "li@example.com", Country = "SG" };

// var bad = new CreateCustomerRequest { Email = "li@example.com" };
// error CS9035: Required member 'CreateCustomerRequest.Country' must be set
// in the object initializer or attribute constructor.
`,
      c`
public sealed class Cart
{
    public List<CartLine> Lines { get; } = [];

    public decimal Subtotal => Lines.Sum(l => l.UnitPrice * l.Quantity);
    public decimal Shipping => Subtotal >= 50m || IsEmpty ? 0m : 4.95m;
    public decimal Total => Subtotal + Shipping;   // never stale: nothing to keep in sync
    public bool IsEmpty => Lines.Count == 0;
}
`,
      c`
public sealed class Customer
{
    // C# 14: 'field' is the compiler-generated backing field
    public required string Email
    {
        get;
        set => field = value.Contains('@')
            ? value.Trim().ToLowerInvariant()
            : throw new ArgumentException("Not an email address", nameof(value));
    }

    public int LoyaltyPoints
    {
        get;
        set => field = Math.Max(0, value);       // never negative
    }
}
`
    ]
  },

  'inheritance': {
    details: [
      "Inheritance lets a class reuse and specialise another class. The derived class gets all the base class's members and can add new ones or change the behaviour of members the base class allows to be changed. A derived object can be used wherever the base type is expected; that substitutability is what polymorphism means.",
      "### Virtual dispatch",
      "A call to a `virtual` method is decided at run time by the object's actual type, not by the type of the variable. The base class opts in with `virtual` (or `abstract`, which also forces derived classes to provide an implementation), and the derived class opts in with `override`. Non-virtual methods are bound at compile time. `sealed override` ends the chain so further subclasses cannot change that member again.",
      "### Hiding is not overriding",
      "If a derived class declares a member with the same name as a non-virtual base member, it **hides** it (the compiler asks you to say `new` to confirm). Hidden members are chosen by the variable's static type, so the same object can behave differently depending on how you reference it. That is almost never what you want; treat the warning as a design smell.",
      "### Use inheritance sparingly",
      "C# allows one base class but any number of interfaces. Deep hierarchies couple subclasses tightly to base-class internals, so a change in the base can break subclasses you have never seen (the fragile base class problem). Prefer composition and interfaces for sharing behaviour, keep hierarchies shallow, mark classes `sealed` unless you deliberately designed them as extension points, and use abstract base classes mainly for template-method style skeletons."
    ],
    examples: [
      c`
public abstract class NotificationChannel
{
    public async Task SendAsync(Customer customer, string message, CancellationToken ct)
    {
        if (!CanReach(customer)) return;
        await DeliverAsync(customer, message, ct);
    }

    protected abstract bool CanReach(Customer customer);
    protected abstract Task DeliverAsync(Customer c, string message, CancellationToken ct);
}

public sealed class SmsChannel(ISmsClient sms) : NotificationChannel
{
    protected override bool CanReach(Customer c) => c.Phone is not null;
    protected override Task DeliverAsync(Customer c, string m, CancellationToken ct) =>
        sms.SendAsync(c.Phone!, m, ct);
}
// new NotificationChannel();  error CS0144: Cannot create an instance of the abstract type
`,
      c`
public class ShippingCalculator
{
    public virtual decimal Rate(Parcel p) => 4.95m + p.WeightKg * 0.80m;
}

public class ExpressShipping : ShippingCalculator
{
    // sealed override: classes deriving from ExpressShipping cannot change this again
    public sealed override decimal Rate(Parcel p) => base.Rate(p) * 2;
}

public sealed class FreeShippingPromo : ShippingCalculator   // no further subclasses
{
    public override decimal Rate(Parcel p) => 0m;
}

ShippingCalculator calc = new ExpressShipping();
Console.WriteLine(calc.Rate(new Parcel(WeightKg: 2)));   // 13.10: decided at run time
`,
      c`
public class Discount
{
    public virtual decimal Percent => 5;
    public string Label => "Standard";
}

public class VipDiscount : Discount
{
    public override decimal Percent => 15;   // overrides: used through ANY reference
    public new string Label => "VIP";        // hides: used only through VipDiscount
}

Discount d = new VipDiscount();
Console.WriteLine(d.Percent);                   // 15
Console.WriteLine(d.Label);                     // Standard   <- the surprise
Console.WriteLine(((VipDiscount)d).Label);      // VIP
`,
      c`
public abstract class Entity
{
    public Guid Id { get; init; } = Guid.CreateVersion7();
}

public interface IAuditable { DateTimeOffset CreatedAt { get; set; } }
public interface ISoftDeletable { bool IsDeleted { get; set; } }

// One base class, any number of interfaces
public sealed class Invoice : Entity, IAuditable, ISoftDeletable
{
    public DateTimeOffset CreatedAt { get; set; }
    public bool IsDeleted { get; set; }
    public decimal Amount { get; set; }
}
// class Invoice : Entity, Document { }   error CS1721: cannot have multiple base classes
`,
      c`
// Sealed by default: free to change internals, and the JIT can devirtualise calls
public sealed class OrderNumberFormatter
{
    public string Format(long n) => $"ORD-{n:D8}";
}

// Designed for inheritance on purpose: one documented hook, the rest locked down
public abstract class PaymentWebhookHandler(IWebhookVerifier verifier)
{
    public async Task HandleAsync(HttpRequest request, CancellationToken ct)
    {
        var evt = await verifier.VerifyAsync(request, ct);   // security step: not overridable
        await OnPaymentAsync(evt, ct);
    }

    protected abstract Task OnPaymentAsync(PaymentEvent evt, CancellationToken ct);
}
`
    ]
  },

  'interfaces': {
    details: [
      "An interface is a contract: a named set of members that a type promises to provide. Code that depends on the interface works with any implementation, which is the foundation of dependency injection, test doubles and plug-in designs. A class or struct can implement many interfaces, and an interface can extend other interfaces.",
      "### Depend on capabilities, not classes",
      "`OrderService` should depend on `IOrderRepository` and `IPaymentGateway`, not on `SqlOrderRepository` and `StripeGateway`. The interface describes what the service needs, the DI container decides which implementation it gets, and a unit test can pass a fake. Interfaces are also how the BCL exposes capabilities: `IEnumerable<T>` (can be iterated), `IDisposable` (holds resources), `IComparable<T>` (can be ordered), `IParsable<T>` (can be parsed).",
      "### Modern interface features",
      "Interfaces used to contain only signatures. **Default interface methods** (C# 8) can carry an implementation, so library authors can add members without breaking existing implementers. **Static abstract members** (C# 11) let an interface require static methods and operators; generic code can then call `T.Parse(...)` or use `+` on a `T`, which is how generic math (`INumber<T>`) works. **Explicit implementation** keeps a member off the class's public surface unless the caller goes through the interface, which is useful when two interfaces define the same member or when an interface member is an implementation detail.",
      "### Design guidance",
      "Make interfaces small and shaped by the consumer, not by the implementation (the Interface Segregation Principle). Do not create an interface for every class out of habit: value objects, DTOs and simple helpers rarely need one. An interface earns its place when there are several implementations, when you need to substitute it in tests, or when it marks a boundary between layers."
    ],
    examples: [
      c`
public interface IOrderRepository
{
    Task<Order?> FindAsync(OrderId id, CancellationToken ct);
    Task AddAsync(Order order, CancellationToken ct);
}

public interface IClock
{
    DateTimeOffset UtcNow { get; }
}

public sealed class SystemClock : IClock
{
    public DateTimeOffset UtcNow => DateTimeOffset.UtcNow;
}

builder.Services.AddSingleton<IClock, SystemClock>();
builder.Services.AddScoped<IOrderRepository, SqlOrderRepository>();
`,
      c`
public sealed class ExportJob : IDisposable, IAsyncDisposable
{
    private readonly FileStream _file = File.Create("orders-export.csv");

    public ValueTask DisposeAsync() => _file.DisposeAsync();   // the one callers should use
    void IDisposable.Dispose() => _file.Dispose();             // hidden unless cast
}

var job = new ExportJob();
// job.Dispose();   error CS1061: 'ExportJob' does not contain a definition for 'Dispose'
await job.DisposeAsync();
`,
      c`
public interface IShippingProvider
{
    Task<Quote> QuoteAsync(Parcel parcel, CancellationToken ct);

    // Added in v2 of the library. Existing implementations still compile.
    async Task<Quote> CheapestAsync(IEnumerable<Parcel> options, CancellationToken ct)
    {
        Quote? best = null;
        foreach (var parcel in options)
        {
            var q = await QuoteAsync(parcel, ct);
            if (best is null || q.Price < best.Price) best = q;
        }
        return best ?? throw new ArgumentException("No parcels given", nameof(options));
    }
}
`,
      c`
using System.Globalization;
using System.Numerics;

// IParsable<T> has a static abstract Parse, so generic code can call T.Parse
static T[] ParseList<T>(string csv) where T : IParsable<T> =>
    [.. csv.Split(',').Select(s => T.Parse(s.Trim(), CultureInfo.InvariantCulture))];

// INumber<T> provides T.Zero and the + operator
static T Total<T>(IEnumerable<T> values) where T : INumber<T>
{
    T sum = T.Zero;
    foreach (var v in values) sum += v;
    return sum;
}

int[] orderIds = ParseList<int>("12, 40, 7");
decimal[] prices = ParseList<decimal>("18.90, 4.50, 12.00");
Console.WriteLine(Total(prices));      // 35.40
`,
      c`
// Too broad: every consumer depends on every method, and fakes are painful
public interface IOrderService
{
    Task PlaceAsync(Order o, CancellationToken ct);
    Task CancelAsync(int id, CancellationToken ct);
    Task RefundAsync(int id, decimal amount, CancellationToken ct);
    Task<byte[]> InvoicePdfAsync(int id, CancellationToken ct);
    Task<IReadOnlyList<Order>> SearchAsync(string query, CancellationToken ct);
}

// Shaped by what each consumer needs
public interface IInvoiceRenderer
{
    Task<byte[]> RenderPdfAsync(int orderId, CancellationToken ct);
}

public sealed class InvoiceEmailJob(IInvoiceRenderer invoices, IMailer mailer) { }
`
    ]
  },

  'strings': {
    details: [
      "`string` is an immutable sequence of UTF-16 code units. Every operation that seems to change a string (`Replace`, `ToUpper`, `+`) returns a new string and leaves the original alone. Immutability makes strings safe to share between threads and to use as dictionary keys, but it means building large strings piece by piece should use `StringBuilder` or a single `string.Join`/`string.Create` call.",
      "### Creating strings",
      "**Interpolated strings** (`$\"...{expr}...\"`) are the everyday way to format: alignment (`{name,-20}`) and format strings (`{total:N2}`, `{date:yyyy-MM-dd}`) go inside the braces. They use the current culture, so `string.Create(CultureInfo.InvariantCulture, $\"...\")` or `FormattableString.Invariant` matters for machine-readable output such as CSV, logs and URLs. **Raw string literals** (`\"\"\"...\"\"\"`) contain quotes and backslashes without escaping and strip common indentation, which is ideal for JSON, SQL, regular expressions and test fixtures.",
      "### Comparing strings correctly",
      "The single most common string bug is comparing with the wrong rules. **Ordinal** comparison compares code units and is right for identifiers, keys, file paths, headers and protocol values; `OrdinalIgnoreCase` is its case-insensitive form. **Culture-aware** comparison follows the linguistic rules of a language and is right only for sorting or matching text that people read. Always pass a `StringComparison` or `StringComparer` explicitly; analyzers (CA1309, CA1310) can enforce it.",
      "### Text is more than ASCII",
      "A user-perceived character can be several `char`s: emoji and many accented letters use surrogate pairs or combining marks. `Length` counts UTF-16 units, not characters, so truncating with `Substring` can split an emoji. Use `StringInfo` or `EnumerateRunes()` when that matters, and `Encoding.UTF8` when converting to bytes for files and network protocols."
    ],
    examples: [
      c`
var us = CultureInfo.GetCultureInfo("en-US");
decimal total = 1234.5m;
var placed = new DateTime(2026, 12, 8, 14, 30, 0);

Console.WriteLine(string.Create(us, $"Total: {total:C2}"));   // Total: $1,234.50
Console.WriteLine($"Placed {placed:yyyy-MM-dd HH:mm}");       // Placed 2026-12-08 14:30

// Alignment: negative = left-align, positive = right-align
foreach (var line in receipt)
    Console.WriteLine($"{line.Sku,-12}{line.Qty,4}{line.Price,10:N2}");
// BEANS-1KG      2     18.90
// FILTER-100     1      4.50
`,
      c`
string sku = "BEANS-1KG";
int qty = 2;

// $$ means {{ }} interpolates, so single braces stay literal JSON
string json = $$"""
    {
      "sku": "{{sku}}",
      "quantity": {{qty}},
      "gift": false
    }
    """;

string sql = """
    SELECT o.Id, o.Total
    FROM Orders o
    WHERE o.Status = 'Paid' AND o.CreatedAt >= @from
    """;

var orderNumber = new Regex("""^ORD-\d{8}-\d{5}$""");   // no doubled backslashes
`,
      c`
// Identifiers, keys, file names, headers: ordinal
bool isAdmin = string.Equals(role, "admin", StringComparison.OrdinalIgnoreCase);
bool isPdf = fileName.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase);
var productsBySku = new Dictionary<string, Product>(StringComparer.OrdinalIgnoreCase);

// Text shown to people: culture-aware ordering
var swedish = StringComparer.Create(CultureInfo.GetCultureInfo("sv-SE"), ignoreCase: true);
var sortedNames = customers.Select(c => c.LastName).Order(swedish);

// Why: under tr-TR, "file".ToUpper() is "FİLE", so culture rules break identifier checks
`,
      c`
string input = "  Espresso Beans , Decaf ,  ";
if (string.IsNullOrWhiteSpace(input)) return;

string[] tags = input.Split(',',
    StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
// ["Espresso Beans", "Decaf"]

string slug = tags[0].ToLowerInvariant().Replace(' ', '-');   // "espresso-beans"
string stored = string.Join(';', tags);                       // "Espresso Beans;Decaf"
bool isDecaf = tags.Contains("decaf", StringComparer.OrdinalIgnoreCase);
bool isInternal = slug.StartsWith("internal-", StringComparison.Ordinal);
`,
      c`
// Exporting 50,000 orders: one growing buffer instead of 50,000 string copies
var sb = new StringBuilder(capacity: 64 * 1024);
sb.AppendLine("OrderId,Customer,Total");
foreach (var o in orders)
{
    sb.Append(o.Id).Append(',')
      .Append(o.CustomerName).Append(',')
      .Append(o.Total.ToString(CultureInfo.InvariantCulture))
      .AppendLine();
}
await File.WriteAllTextAsync("orders.csv", sb.ToString());

// Avoid: += copies the whole string every time, O(n^2) overall
// string csv = ""; foreach (var o in orders) csv += o.Id + "," + o.Total + "\n";
`
    ]
  },

  'nullable': {
    details: [
      "Tony Hoare called the null reference his billion-dollar mistake: any reference could be null, and nothing warned you before a `NullReferenceException` at run time. **Nullable reference types** (NRT, C# 8) fix this at compile time. With the feature on, a plain reference type such as `string` means 'never null', `string?` means 'may be null', and the compiler warns when you might dereference a null or assign null to a non-nullable variable.",
      "### Flow analysis",
      "The compiler tracks the null state of every variable through your code. After `if (x is null) return;`, `x` is known to be non-null; after `x ??= new()`, too. Methods like `string.IsNullOrEmpty` carry attributes that teach the analysis what they check. The result is that most code needs no extra annotations: you mark what can be null, and the compiler tells you where you forgot to handle it.",
      "### Annotations for tricky APIs",
      "Some contracts cannot be expressed with `?` alone: a `TryGet` method whose out value is non-null only when it returns true, a method that never returns, or a parameter that may be null on input but not after the call. Attributes in `System.Diagnostics.CodeAnalysis` describe these: `[NotNullWhen(true)]`, `[MaybeNullWhen(false)]`, `[NotNullIfNotNull]`, `[DoesNotReturn]`, `[MemberNotNull]`.",
      "### Limits",
      "NRT is a compile-time feature only; the runtime type of `string` and `string?` is the same. Nulls still arrive from code compiled without the feature, from reflection, from deserialisers and from the null-forgiving operator `!`. So keep run-time guards on public entry points, and consider `JsonSerializerOptions.RespectNullableAnnotations` (.NET 9+) so JSON input honours your annotations. Turn the feature on for new projects and enable it file by file (`#nullable enable`) when migrating old ones."
    ],
    examples: [
      c`
// <Nullable>enable</Nullable> in the project file
public sealed class Customer
{
    public string Email { get; set; } = "";     // never null
    public string? Phone { get; set; }          // may be null: callers must check

    public string SmsNumber() => Phone.Trim();
    // warning CS8602: Dereference of a possibly null reference.

    public string? SmsNumberSafe() => Phone?.Trim();
}
`,
      c`
public string ShippingLabel(Order? order)
{
    if (order is null) return "No order";

    // From here on the compiler knows order is not null: no warnings
    string city = order.ShippingAddress?.City ?? "Unknown city";
    return $"{order.Number} to {city}";
}
`,
      c`
// Acceptable: you know it is set, the compiler cannot prove it
string connectionString = builder.Configuration.GetConnectionString("Shop")!;

// Better: a clear message at startup instead of a NullReferenceException later
string cs = builder.Configuration.GetConnectionString("Shop")
    ?? throw new InvalidOperationException("ConnectionStrings:Shop is not configured");

// Common idiom for EF Core navigation properties the ORM fills in
public class OrderEntity
{
    public Customer Customer { get; set; } = null!;
}
`,
      c`
using System.Diagnostics.CodeAnalysis;

public sealed class ProductCache
{
    private readonly Dictionary<string, Product> _bySku = [];

    public bool TryGet(string sku, [NotNullWhen(true)] out Product? product) =>
        _bySku.TryGetValue(sku, out product);
}

if (cache.TryGet("BEANS-1KG", out var product))
    Console.WriteLine(product.Name);   // no warning: non-null when TryGet returned true

[return: NotNullIfNotNull(nameof(input))]
static string? NormalizeSku(string? input) => input?.Trim().ToUpperInvariant();
`,
      c`
public sealed class RefundService
{
    // A public API: callers may have NRT off, or pass values built by reflection
    public Task RefundAsync(Order order, string reason, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(order);
        ArgumentException.ThrowIfNullOrWhiteSpace(reason);
        return ProcessAsync(order, reason, ct);
    }
}

// JSON is another source of nulls the compiler never sees
var opts = new JsonSerializerOptions { RespectNullableAnnotations = true };   // .NET 9+
var req = JsonSerializer.Deserialize<RefundRequest>("""{ "orderId": 5 }""", opts);
// JsonException: Reason is non-nullable but the JSON did not provide it
`
    ]
  },

  'enums': {
    details: [
      "An enum is a value type that gives names to a set of integer constants. `OrderStatus.Shipped` is far clearer than `2`, the compiler checks you use the right enum type, and IDEs can list the possible values. Under the hood an enum is just its underlying integer type (`int` by default), so it is as cheap as a number.",
      "### Enums are open sets",
      "Nothing stops `(OrderStatus)42` at run time; the CLR happily stores any value of the underlying type. That matters whenever values come from outside your code: databases, JSON, query strings, message queues. Validate with `Enum.IsDefined`, handle unknown values in switch expressions, and give stored or transmitted enums explicit numbers so that reordering members never changes their meaning.",
      "### Flags",
      "A `[Flags]` enum represents a set of options combined with bitwise OR. Each member must be a distinct power of two (1, 2, 4, 8 ...), plus optional combinations such as `All`. `HasFlag` or `(value & Flag) != 0` tests membership, `|=` adds a flag and `&= ~Flag` removes one. `ToString()` on a flags value lists the names, which makes logs readable.",
      "### Converting to and from text",
      "`ToString()` gives the member name; `Enum.Parse` and `Enum.TryParse` go the other way and accept numeric strings too, which is another reason to check `IsDefined`. For JSON APIs, `JsonStringEnumConverter` serialises enums as names instead of numbers, which keeps payloads readable and stable if members are reordered. When an enum starts to need behaviour or extra data per value, consider a small class hierarchy or a record with static instances instead."
    ],
    examples: [
      c`
public enum OrderStatus { Pending, Paid, Shipped, Delivered, Cancelled }   // int: 0..4

public enum Priority : byte { Low = 1, Normal = 5, High = 10 }   // 1 byte each

// Values stored in a database or sent over the wire: pin them explicitly,
// and never renumber. Add new members with new numbers.
public enum PaymentMethod
{
    Card = 1,
    BankTransfer = 2,
    PayPal = 3,
    ApplePay = 4
}
`,
      c`
var status = (OrderStatus)42;        // compiles and runs: no error
Console.WriteLine(status);            // 42

// Values from outside (query strings, messages, old database rows): validate
if (!Enum.IsDefined(status))
    return Results.BadRequest($"Unknown order status {(int)status}");
`,
      c`
[Flags]
public enum NotificationPrefs
{
    None  = 0,
    Email = 1,
    Sms   = 2,
    Push  = 4,
    All   = Email | Sms | Push
}

var prefs = NotificationPrefs.Email | NotificationPrefs.Push;
Console.WriteLine(prefs);                                  // Email, Push
Console.WriteLine(prefs.HasFlag(NotificationPrefs.Sms));   // False

prefs |= NotificationPrefs.Sms;          // opt in to SMS
prefs &= ~NotificationPrefs.Email;       // opt out of email
Console.WriteLine(prefs);                // Sms, Push
`,
      c`
// GET /orders?status=shipped
app.MapGet("/orders", (string? status, ShopDb db) =>
{
    if (status is null) return Results.Ok(db.Orders.Take(50));

    // TryParse also accepts "42", so check IsDefined as well
    if (!Enum.TryParse<OrderStatus>(status, ignoreCase: true, out var s) || !Enum.IsDefined(s))
        return Results.BadRequest(
            "status must be one of: " + string.Join(", ", Enum.GetNames<OrderStatus>()));

    return Results.Ok(db.Orders.Where(o => o.Status == s).Take(50));
});
`
    ]
  },

  'tuples': {
    details: [
      "A tuple groups a few values without declaring a type: `(string Sku, int Quantity)`. C# tuples are `System.ValueTuple` structs, so they are cheap, mutable value types. They are ideal for returning several values from a private method, for temporary groupings in LINQ and for composite dictionary keys.",
      "### Names are compile-time sugar",
      "Element names such as `Sku` and `Quantity` exist only in the compiler; at run time the fields are `Item1`, `Item2` and so on. Names flow through `var` and method return types, and are inferred from variable names (`(sku, qty)` produces elements named `sku` and `qty`). Because names are not part of the type, `(int Count, decimal Sum)` and `(int A, decimal B)` are the same type and convert freely, which is convenient but can hide mistakes.",
      "### Deconstruction",
      "Deconstruction unpacks a tuple into separate variables: `var (subtotal, vat) = Calculate(cart);`. It also works for records (which generate a `Deconstruct` method), `KeyValuePair` in `foreach`, and any type you give a `Deconstruct` method. The discard `_` ignores parts you do not need; discards also work for `out` parameters and for explicitly ignoring a returned task.",
      "### When to switch to a named type",
      "Tuples are best at short range: inside a method or between private helpers. Once a shape crosses an API boundary, is stored, serialised or documented, give it a name with a `record`. A record has the same convenience (value equality, deconstruction, `with`) and makes the code self-explanatory, discoverable and easy to extend."
    ],
    examples: [
      c`
static (decimal Subtotal, decimal Vat, decimal Total) PriceBreakdown(
    IEnumerable<CartLine> lines, decimal vatRate)
{
    decimal subtotal = lines.Sum(l => l.UnitPrice * l.Quantity);
    decimal vat = Math.Round(subtotal * vatRate, 2);
    return (subtotal, vat, subtotal + vat);
}

var price = PriceBreakdown(cart.Lines, 0.21m);
Console.WriteLine($"{price.Subtotal} + {price.Vat} VAT = {price.Total}");
// In IL these are Item1, Item2 and Item3 of ValueTuple<decimal, decimal, decimal>
`,
      c`
var lastSynced = (Warehouse: "AMS-1", Version: 418);
var current    = (Warehouse: "AMS-1", Version: 418);
Console.WriteLine(lastSynced == current);       // True: compared element by element

// Tuples make convenient composite dictionary keys
var stock = new Dictionary<(string Sku, string Warehouse), int>
{
    [("BEANS-1KG", "AMS-1")] = 140,
    [("BEANS-1KG", "RTM-2")] = 35
};
Console.WriteLine(stock[("BEANS-1KG", "RTM-2")]);   // 35
`,
      c`
var (_, vat, total) = PriceBreakdown(cart.Lines, 0.21m);   // ignore the subtotal

if (!int.TryParse(quantityText, out _))                   // only care whether it parses
    return Results.BadRequest("Quantity must be a number");

// Fire and forget, made explicit (the method must handle its own exceptions)
_ = analytics.TrackAsync("checkout_completed", order.Id);
`,
      c`
// Fine: a private helper whose result is used straight away
var (shipped, failed) = Count(results);
static (int Shipped, int Failed) Count(IReadOnlyList<ShipResult> rs) =>
    (rs.Count(r => r.Ok), rs.Count(r => !r.Ok));

// Better on a public API: the shape has a name, docs and room to grow
public sealed record ShipmentBatchResult(int Shipped, int Failed, IReadOnlyList<string> Errors);

public interface IShippingService
{
    Task<ShipmentBatchResult> ShipAsync(IReadOnlyList<Order> batch, CancellationToken ct);
}
`
    ]
  },

  'dates-times': {
    details: [
      "Time handling is where many production bugs hide: orders stamped with the server's local time, reports off by an hour twice a year, 'tomorrow' calculated in the wrong country. .NET gives you several types, and picking the right one for each concept prevents most of these bugs.",
      "### Instants versus calendar values",
      "An **instant** is a point on the global timeline, the same everywhere: when an order was placed, when a token expires. Represent it with `DateTimeOffset` (or a UTC `DateTime`), and store it as UTC or with its offset. A **calendar value** is something people read on a calendar or clock without a time zone: a birthday, an invoice due date, opening hours. Represent those with `DateOnly` and `TimeOnly` so you never invent a fake midnight or a fake date that later shifts across a time zone.",
      "### DateTime's Kind problem",
      "`DateTime` carries a `Kind` of Utc, Local or Unspecified. Values parsed from strings or read from many databases are Unspecified, and conversion methods guess what you meant. `DateTimeOffset` removes the ambiguity because the offset is part of the value. Use `DateTime.UtcNow` or `TimeProvider` for 'now', never `DateTime.Now` on a server, whose local time zone is an accident of deployment.",
      "### Time zones and testability",
      "Convert to a user's time zone only at the edges (display, user input), using `TimeZoneInfo` with IANA ids such as `Europe/Amsterdam`, which work on every OS. Daylight-saving transitions create local times that do not exist or happen twice, so be explicit about how you resolve them. For code that depends on the current time, inject `TimeProvider` (.NET 8+): production uses `TimeProvider.System`, tests use `FakeTimeProvider` to freeze or advance time, and timers and `Task.Delay` respect it too."
    ],
    examples: [
      c`
var local  = DateTime.Now;                          // Kind = Local (the server's zone!)
var utc    = DateTime.UtcNow;                       // Kind = Utc
var parsed = DateTime.Parse("2026-12-08 09:00");    // Kind = Unspecified: which zone?

// DateTimeOffset keeps the offset, so the instant is unambiguous
var placedAt = DateTimeOffset.Parse("2026-12-08T09:00:00+07:00");
Console.WriteLine(placedAt.UtcDateTime.ToString("u"));   // 2026-12-08 02:00:00Z
Console.WriteLine(placedAt.ToUnixTimeSeconds());         // 1796695200
`,
      c`
public sealed record Customer(string Name, DateOnly BirthDate);

public sealed record StoreHours(DayOfWeek Day, TimeOnly Opens, TimeOnly Closes)
{
    public bool IsOpenAt(TimeOnly time) => time.IsBetween(Opens, Closes);
}

var saturday = new StoreHours(DayOfWeek.Saturday, new(9, 0), new(17, 30));
Console.WriteLine(saturday.IsOpenAt(new TimeOnly(18, 0)));   // False

DateOnly invoiceDue = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(30);   // no fake 00:00
`,
      c`
var saigon    = TimeZoneInfo.FindSystemTimeZoneById("Asia/Ho_Chi_Minh");
var amsterdam = TimeZoneInfo.FindSystemTimeZoneById("Europe/Amsterdam");

// A flash sale starts at one instant worldwide; show it in each customer's zone
var saleStart = new DateTimeOffset(2026, 12, 12, 2, 0, 0, TimeSpan.Zero);
Console.WriteLine(TimeZoneInfo.ConvertTime(saleStart, saigon));     // 12/12/2026 9:00:00 AM +07:00
Console.WriteLine(TimeZoneInfo.ConvertTime(saleStart, amsterdam));  // 12/12/2026 3:00:00 AM +01:00
`,
      c`
public sealed class CouponValidator(TimeProvider time)
{
    public bool IsValid(Coupon coupon) => time.GetUtcNow() < coupon.ExpiresAt;
}

builder.Services.AddSingleton(TimeProvider.System);

// In a test (package Microsoft.Extensions.TimeProvider.Testing)
var clock = new FakeTimeProvider(new DateTimeOffset(2026, 12, 31, 23, 0, 0, TimeSpan.Zero));
var validator = new CouponValidator(clock);
var nye = new Coupon("NYE26", ExpiresAt: new(2027, 1, 1, 0, 0, 0, TimeSpan.Zero));

Assert.True(validator.IsValid(nye));
clock.Advance(TimeSpan.FromHours(2));
Assert.False(validator.IsValid(nye));
`,
      c`
// Package NodaTime: explicit types for each concept
using NodaTime;

var zone = DateTimeZoneProviders.Tzdb["Europe/Amsterdam"];
var deliveryDay = new LocalDate(2027, 3, 28);          // clocks jump from 02:00 to 03:00

ZonedDateTime slot = deliveryDay.At(new LocalTime(2, 30)).InZoneLeniently(zone);
Console.WriteLine(slot);   // 2027-03-28T03:30:00 Europe/Amsterdam (+02): 02:30 never happened

Instant now = SystemClock.Instance.GetCurrentInstant();
Duration untilSlot = slot.ToInstant() - now;
`
    ]
  },

  'structs-records': {
    details: [
      "C# gives you four ways to declare a type that holds data: `class`, `struct`, `record` (a record class) and `record struct`. They differ on two independent axes: whether the type is a **reference type or a value type**, and whether equality is based on **identity or on values**.",
      "### Classes: identity and behaviour",
      "A class is a reference type with reference equality by default: two `Customer` objects with identical fields are still different customers. Use classes for entities with identity and a lifecycle (orders, accounts, aggregates), for services, and for anything large or mutable.",
      "### Structs: small values",
      "A struct is a value type: copied on assignment, no separate heap allocation, and it cannot be null. Use it for small, immutable values that represent one thing, such as money, coordinates, colour or a strongly typed id. Mark it `readonly struct` so the compiler enforces immutability and avoids defensive copies. Keep it small (about 16 bytes is a good guideline), because every assignment copies all of it.",
      "### Records: data with value equality",
      "A record generates value-based `Equals` and `GetHashCode`, `==` and `!=`, a readable `ToString`, deconstruction and support for `with` expressions that copy with changes. A positional record (`record Money(decimal Amount, string Currency)`) also gets a constructor and init-only properties. `record` is a class; `record struct` is the value-type version, and `readonly record struct` is the immutable one. Records are a natural fit for DTOs, messages, events, query results and value objects in domain-driven design."
    ]
  },

  'collections': {
    details: [
      "The right collection makes code both simpler and faster, because each one is optimised for a particular way of accessing data. Choosing well is mostly a question of how you will look things up and whether the data changes.",
      "### The everyday three",
      "`List<T>` is a resizable array: fast access by index and fast appends, but `Contains` and `Remove` scan the whole list. `Dictionary<TKey, TValue>` is a hash table: near-constant-time lookup by key, so it is the right choice whenever you find items by id, SKU or name. `HashSet<T>` stores unique values with fast membership tests and set operations (union, intersection, except). Always give string-keyed dictionaries and sets an explicit comparer such as `StringComparer.OrdinalIgnoreCase`.",
      "### Order and priority",
      "`Queue<T>` (first in, first out) and `Stack<T>` (last in, first out) model work lists and undo histories. `PriorityQueue<TElement, TPriority>` returns the item with the lowest priority value first, which suits schedulers and shortest-path searches. `SortedDictionary` and `SortedSet` keep items ordered at the cost of slower operations. `LinkedList<T>` is rarely the best choice in practice because of poor memory locality.",
      "### Read-only, immutable and frozen",
      "Expose collections as `IReadOnlyList<T>` or `IReadOnlyDictionary<TKey, TValue>` so callers cannot modify your internal state. **Immutable collections** (`ImmutableList`, `ImmutableDictionary`) return a new collection on every change and are safe to share between threads. **Frozen collections** (`FrozenDictionary`, `FrozenSet`, .NET 8+) are built once and optimised for extremely fast reads, ideal for configuration and lookup tables loaded at startup. For producer/consumer and shared caches, use `ConcurrentDictionary`, `ConcurrentQueue` or `Channel<T>`."
    ]
  },

  'csharp-versions': {
    details: [
      "C# evolves every year alongside .NET, and each version mostly adds conveniences that make common code shorter and safer. Knowing which version introduced a feature helps you read code written in different eras and explains compiler errors when a project targets an older framework.",
      "### Language version follows the target framework",
      "By default the compiler picks the C# version that matches the target framework: C# 12 for .NET 8, C# 13 for .NET 9, C# 14 for .NET 10, C# 15 for .NET 11. You can set `<LangVersion>` explicitly, but features that need runtime support (default interface methods, static abstract members, `ref` fields) only work on frameworks that provide it. Libraries that target older frameworks can still use most syntax-only features.",
      "### The big shifts",
      "C# 7 brought tuples, pattern matching basics and `ref` returns. C# 8 added nullable reference types, async streams, ranges and switch expressions. C# 9 introduced records, init-only setters and top-level statements. C# 10 brought file-scoped namespaces and global usings. C# 11 added raw string literals, `required` members and generic math through static abstract interface members. C# 12 added primary constructors for all classes and collection expressions. C# 13 extended `params` to spans and collections and introduced the `Lock` type. C# 14 added extension members, the `field` keyword and null-conditional assignment. C# 15 (.NET 11) added union types, `closed` class hierarchies and labeled `break` and `continue`.",
      "### Adopting new features",
      "New syntax is usually optional, and existing code keeps compiling. A good approach is to adopt features that remove bugs or noise (nullable reference types, file-scoped namespaces, collection expressions, `required`) and let the IDE's suggestions and `dotnet format` apply them consistently across the codebase."
    ]
  }
});
