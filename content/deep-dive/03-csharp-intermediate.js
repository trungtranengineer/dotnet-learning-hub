DN.deepDive({
  'generics': {
    details: [
      "Generics let you write a type or method once and use it with many types while keeping full type safety. `List<Order>` only accepts orders, so you never cast and never get an `InvalidCastException`, and the same `List<T>` code serves every element type. Before generics (.NET 1.x), collections stored `object`, which meant casts everywhere and boxing for every number.",
      "### Constraints tell the compiler what T can do",
      "Inside a generic method the compiler only lets you use members it knows `T` has. Constraints add that knowledge: `where T : IEntity` lets you read `item.Id`, `where T : new()` lets you call `new T()`, `where T : struct` or `class` restricts to value or reference types, `notnull` forbids nullable types, and `unmanaged` allows raw memory operations. Since C# 11 a constraint can also require static members (`where T : INumber<T>`), which enables generic math.",
      "### How the runtime implements generics",
      "Unlike Java, .NET generics are kept at run time (reified), so `typeof(T)` works and `List<int>` really stores ints. The JIT generates one shared machine-code body for all reference-type arguments (they are all pointer-sized) and a specialised body for each value-type argument. That is why generic collections of structs are fast and allocation-free, and why `List<int>` does not box.",
      "### Designing generic APIs",
      "Let the compiler infer type arguments where possible, keep constraints minimal, and prefer generic methods over generic classes when only one operation needs the type parameter. Variance (`in`/`out`) on interfaces and delegates makes generic types more flexible, and C# 13's `allows ref struct` lets generic code accept span types for high-performance scenarios."
    ],
    examples: [
      c`
public interface IEntity { Guid Id { get; } }

// class + interface constraint: T is a reference type with an Id
public sealed class InMemoryRepository<T> where T : class, IEntity
{
    private readonly Dictionary<Guid, T> _items = [];
    public void Add(T item) => _items[item.Id] = item;
    public T? Find(Guid id) => _items.GetValueOrDefault(id);
}

// unmanaged: T has no references, so its raw bytes can be hashed directly
static string Fingerprint<T>(ReadOnlySpan<T> values) where T : unmanaged =>
    Convert.ToHexString(SHA256.HashData(MemoryMarshal.AsBytes(values)));

Console.WriteLine(Fingerprint<int>([1042, 1043, 1044])[..16]);
`,
      c`
static T? LastOrDefault<T>(IReadOnlyList<T> items) =>
    items.Count > 0 ? items[^1] : default;

Console.WriteLine(LastOrDefault(new List<string>()) ?? "(null)");   // (null)
Console.WriteLine(LastOrDefault(new List<int>()));                  // 0

// Note: for an unconstrained T, T? on a value type is just T,
// so the int version returns 0, not null.
`,
      c`
// Pre-generics: ArrayList stores object, so every int is boxed
var legacy = new System.Collections.ArrayList();
for (int i = 0; i < 1_000_000; i++) legacy.Add(i);     // 1,000,000 small heap objects

// List<int> stores the ints inline in one int[]: no boxing
var quantities = new List<int>(capacity: 1_000_000);
for (int i = 0; i < 1_000_000; i++) quantities.Add(i);  // one 4 MB array

// The JIT compiles List<int> and List<decimal> separately (specialised code),
// while List<Order>, List<Customer> and List<string> share one compiled body.
`,
      c`
static T Clamp<T>(T value, T min, T max) where T : IComparable<T> =>
    value.CompareTo(min) < 0 ? min : value.CompareTo(max) > 0 ? max : value;

int qty = Clamp(requestedQty, 1, 99);                    // T inferred as int
decimal pct = Clamp(discountPercent, 0m, 50m);           // T inferred as decimal
DateOnly day = Clamp(requestedDay, earliest, latest);    // any IComparable<T>

// When T appears only in the return type, it cannot be inferred:
var order = JsonSerializer.Deserialize<Order>(json);     // must be written
`,
      c`
// .NET 9's alternate lookup relies on 'allows ref struct':
// Dictionary<string, int>.GetAlternateLookup<TAlternateKey>() where TAlternateKey : allows ref struct
var stock = new Dictionary<string, int>(StringComparer.Ordinal) { ["BEANS-1KG"] = 140 };
var bySpan = stock.GetAlternateLookup<ReadOnlySpan<char>>();

ReadOnlySpan<char> line = "BEANS-1KG;3";
ReadOnlySpan<char> sku = line[..line.IndexOf(';')];
if (bySpan.TryGetValue(sku, out int onHand))            // no string allocated for the key
    Console.WriteLine(onHand);                           // 140

// Your own generic code can opt in the same way
static int Measure<T>(T value, Func<T, int> size) where T : allows ref struct => size(value);
`
    ]
  },

  'variance': {
    details: [
      "Variance answers a simple question: if `CardPayment` derives from `Payment`, can a generic type built on `CardPayment` be used where one built on `Payment` is expected? For some generic types the answer is safely yes, for others it is safely the reverse, and for many it must be no.",
      "### Covariance: things that only come out",
      "If a generic interface only ever returns `T` (it produces values), then a producer of `CardPayment` is also a valid producer of `Payment`. Such type parameters are marked `out`: `IEnumerable<out T>`, `IReadOnlyList<out T>`, `IAsyncEnumerable<out T>`, `Func<out TResult>`. That is why you can pass a `List<CardPayment>` to a method that takes `IEnumerable<Payment>`.",
      "### Contravariance: things that only go in",
      "If a generic interface only ever accepts `T` (it consumes values), the direction flips: something that can handle any `Payment` can certainly handle a `CardPayment`. Such parameters are marked `in`: `IComparer<in T>`, `IEqualityComparer<in T>`, `Action<in T>`, `IHandler<in TMessage>` in your own code. A comparer written for the base type works for every derived type.",
      "### Where variance does not apply",
      "Variance only exists on interfaces and delegates, and only for reference-type arguments, because converting a value type to a base type requires boxing, which would change the representation. Classes such as `List<T>` are invariant, partly because `List<T>` both accepts and returns `T`. Arrays are the historical exception: they are covariant, so the runtime must check every write, and a wrong write throws `ArrayTypeMismatchException`. When designing your own interfaces, add `out` or `in` whenever a type parameter is used in only one direction."
    ],
    examples: [
      c`
IReadOnlyList<CardPayment> cardPayments = LoadCardPayments();

IEnumerable<Payment> all = cardPayments;            // IEnumerable<out T>: covariant
decimal total = SumAmounts(cardPayments);           // pass the more specific sequence

Func<CardPayment> latestCard = () => cardPayments[^1];
Func<Payment> latest = latestCard;                   // Func<out TResult> is covariant too

static decimal SumAmounts(IEnumerable<Payment> payments) => payments.Sum(p => p.Amount);

public record Payment(decimal Amount);
public record CardPayment(decimal Amount, string Network) : Payment(Amount);
`,
      c`
// A handler that can audit ANY payment...
Action<Payment> audit = p => logger.LogInformation("Payment of {Amount}", p.Amount);
// ...is accepted where a handler for card payments is required (Action<in T>)
Action<CardPayment> onCardPayment = audit;

// One comparer for the base type serves every derived type (IComparer<in T>)
IComparer<Payment> byAmount = Comparer<Payment>.Create((a, b) => a.Amount.CompareTo(b.Amount));
var largestFirst = new SortedSet<CardPayment>(byAmount);
`,
      c`
IEnumerable<string> skus = ["BEANS-1KG", "FILTER-100"];
IEnumerable<object> asObjects = skus;           // OK: string is a reference type

IEnumerable<int> quantities = [1, 2, 3];
// IEnumerable<object> boxed = quantities;      // error CS0266: int is a value type
IEnumerable<object> boxed = quantities.Cast<object>();   // box explicitly instead

// Classes are never variant, even when it would be safe:
// List<object> list = new List<string>();     // error CS0029
`,
      c`
List<CardPayment> cards = [new(20m, "Visa")];

// List<Payment> payments = cards;   // error CS0029
// If it compiled, payments.Add(new BankTransfer(5m)) would put a
// BankTransfer into a List<CardPayment>.

IReadOnlyList<Payment> view = cards;  // fine: IReadOnlyList<out T> can only read
Console.WriteLine(view[0].Amount);
`,
      c`
Payment[] payments = new CardPayment[2];        // allowed: arrays are covariant
payments[0] = new CardPayment(10m, "Visa");     // fine
payments[1] = new Payment(5m);                  // ArrayTypeMismatchException at run time

// Every store into a reference-type array is type-checked by the runtime,
// a small hidden cost that List<T> (invariant) does not have.
`
    ]
  },

  'delegates-lambdas': {
    details: [
      "A **delegate** is a type-safe reference to a method: an object you can store, pass around and invoke later. `Func<...>` (returns a value), `Action<...>` (returns nothing) and `Predicate<T>` cover almost every need, so you rarely declare your own delegate types. A **lambda** (`o => o.Total > 100`) is the concise syntax for creating a delegate (or, for `IQueryable`, an expression tree) inline.",
      "### Closures",
      "When a lambda uses a local variable from the surrounding method, the compiler **captures** it: it moves the variable into a hidden class shared by the method and the lambda. The lambda therefore sees the variable, not a snapshot of its value, and the variable lives as long as the delegate does. That is powerful, but it allocates a closure object and a delegate, and it can extend lifetimes unexpectedly. `static` lambdas forbid capturing, which documents and enforces that no allocation happens.",
      "### Multicast delegates",
      "Every delegate can hold a list of methods. `+=` appends, `-=` removes, and invoking runs them in order. Events are built on this. If the delegate returns a value, only the last method's result survives, so multicast is really meant for `void` notifications.",
      "### Local functions versus lambdas",
      "A local function is a named method declared inside another method. It can capture variables like a lambda, but when called directly it uses a struct for captured state and allocates nothing; it can be recursive and generic; and it can use `yield`. Use local functions for helper logic inside a method, and lambdas when you need to pass behaviour to another method such as LINQ, `Task.Run` or an event."
    ],
    examples: [
      c`
var attempts = 0;
Func<bool> shouldRetry = () => ++attempts <= 3;   // captures the variable itself
shouldRetry(); shouldRetry();
Console.WriteLine(attempts);                      // 2: the lambda changed the outer variable

// Closures over a for-loop variable see its final value
var labels = new List<Func<string>>();
for (int slot = 0; slot < 3; slot++) labels.Add(() => $"delivery slot {slot}");
Console.WriteLine(labels[0]());                   // delivery slot 3

// foreach creates a fresh variable per iteration, so it prints slot 0, 1, 2 as expected
`,
      c`
decimal vatRate = 0.21m;

// var gross = prices.Select(static p => p * (1 + vatRate));
// error CS8820: A static anonymous function cannot contain a reference to 'vatRate'.

var gross = prices.Select(static p => p * 1.21m);   // no closure allocated

// Pass state explicitly instead of capturing it
var price = priceCache.GetOrAdd(sku,
    static (key, repo) => repo.LoadPrice(key),        // no capture
    priceRepository);
`,
      c`
Action<Order> onPlaced = order => emails.SendConfirmation(order);
onPlaced += order => inventory.Reserve(order.Lines);
onPlaced += order => metrics.OrdersPlaced.Add(1);

onPlaced(order);                                     // all three run, in order
Console.WriteLine(onPlaced.GetInvocationList().Length);   // 3

// With Func<T>, every handler runs but only the LAST result is returned:
Func<decimal> quote = () => 4.95m;
quote += () => 7.50m;
Console.WriteLine(quote());                          // 7.50
`,
      c`
public decimal ShippingCost(Order order)
{
    decimal total = 0;
    foreach (var line in order.Lines)
        total += LineCost(line);            // direct call: no delegate, no allocation
    return total + Surcharge(order.Country);

    decimal LineCost(OrderLine line) => line.WeightKg * RatePerKg(line.Category);
    static decimal RatePerKg(string category) => category == "Fragile" ? 1.20m : 0.80m;
    static decimal Surcharge(string country) => country is "IS" or "NO" ? 15m : 0m;
}
`,
      c`
// C# 12: default parameter values on lambdas
var formatPrice = (decimal amount, string currency = "EUR") => $"{amount:N2} {currency}";
Console.WriteLine(formatPrice(18.9m));          // 18.90 EUR
Console.WriteLine(formatPrice(18.9m, "USD"));   // 18.90 USD

// Attributes on lambdas: minimal APIs read them for auth, metadata and binding
app.MapGet("/admin/orders/{id:int}",
    [Authorize(Policy = "Staff")] async (int id, ShopDb db) =>
        await db.Orders.FindAsync(id) is { } o ? Results.Ok(o) : Results.NotFound());
`
    ]
  },

  'events': {
    details: [
      "An **event** is a delegate field wrapped so that outsiders can only subscribe (`+=`) and unsubscribe (`-=`); only the declaring class can raise it or replace the handler list. It is the classic observer pattern built into the language and is used throughout UI frameworks (`Click`), file watchers (`Created`) and the BCL (`AppDomain.UnhandledException`).",
      "### The conventions",
      "Declare events as `event EventHandler<TEventArgs>?`, where the arguments class derives from `EventArgs` (or is any type since .NET 4.5) and carries the data. Handlers receive the sender and the arguments. Raise the event from a protected virtual `OnXxx` method in classes designed for inheritance, and use the null-conditional `?.Invoke` so raising with no subscribers is a no-op.",
      "### Lifetime and threading",
      "The publisher holds strong references to all subscribers through the delegate list. If a long-lived publisher (a singleton service, a static event) has short-lived subscribers (pages, view models, per-request objects), forgetting to unsubscribe keeps those subscribers alive forever: one of the most common memory leaks in .NET apps. Handlers also run synchronously on the thread that raised the event, one after another, and an exception in one stops the rest and propagates into the publisher.",
      "### When to use something else",
      "Events fit in-process, synchronous notifications within one component. For asynchronous processing with back-pressure use `Channel<T>`; for composable streams of values use `IObservable<T>` and Reactive Extensions; for notifications between services or processes use a message broker. `async void` event handlers are the one accepted place for `async void`, but their exceptions cannot be caught by the publisher."
    ],
    examples: [
      c`
public sealed class StockLevelChangedEventArgs(string sku, int oldQty, int newQty) : EventArgs
{
    public string Sku { get; } = sku;
    public int OldQuantity { get; } = oldQty;
    public int NewQuantity { get; } = newQty;
}

public sealed class Inventory
{
    private readonly Dictionary<string, int> _stock = [];

    public event EventHandler<StockLevelChangedEventArgs>? StockLevelChanged;
}
`,
      c`
public void SetQuantity(string sku, int quantity)
{
    var old = _stock.GetValueOrDefault(sku);
    _stock[sku] = quantity;
    StockLevelChanged?.Invoke(this, new StockLevelChangedEventArgs(sku, old, quantity));
}

// Subscriber
inventory.StockLevelChanged += (sender, e) =>
{
    if (e.NewQuantity < 5 && e.OldQuantity >= 5)
        alerts.Raise($"Low stock: {e.Sku} ({e.NewQuantity} left)");
};
`,
      c`
// PriceFeed is a singleton; each dashboard tile subscribes to it
public sealed class PriceTile : IDisposable
{
    private readonly PriceFeed _feed;

    public PriceTile(PriceFeed feed)
    {
        _feed = feed;
        _feed.PriceChanged += OnPriceChanged;    // the feed now references this tile
    }

    private void OnPriceChanged(object? sender, PriceChangedEventArgs e) => Redraw(e.Sku, e.Price);

    // Without this, every closed tile stays in memory for the life of the app
    public void Dispose() => _feed.PriceChanged -= OnPriceChanged;
}
`,
      c`
checkout.OrderPlaced += (_, e) => Console.WriteLine("1: confirmation queued");
checkout.OrderPlaced += (_, e) => throw new HttpRequestException("analytics is down");
checkout.OrderPlaced += (_, e) => Console.WriteLine("3: stock reserved");   // never runs

checkout.Place(order);   // the exception surfaces inside Place, on the caller's thread

// If every handler must run, invoke them one by one:
foreach (var handler in OrderPlaced?.GetInvocationList() ?? [])
{
    try { ((EventHandler<OrderPlacedEventArgs>)handler)(this, args); }
    catch (Exception ex) { logger.LogError(ex, "OrderPlaced handler failed"); }
}
`,
      c`
// In-process, async, with back-pressure: a Channel instead of an event
var placedOrders = Channel.CreateBounded<OrderPlaced>(capacity: 1_000);

// Publisher (e.g. the checkout endpoint)
await placedOrders.Writer.WriteAsync(new OrderPlaced(order.Id, order.Total), ct);

// Consumer (e.g. a BackgroundService)
await foreach (var evt in placedOrders.Reader.ReadAllAsync(ct))
    await emails.SendConfirmationAsync(evt.OrderId, ct);

// Between services: publish OrderPlaced to RabbitMQ, Azure Service Bus or Kafka instead
`
    ]
  },

  'linq': {
    details: [
      "LINQ (Language Integrated Query) is a set of operators for querying any sequence with the same vocabulary: filter with `Where`, shape with `Select`, sort with `OrderBy`, group with `GroupBy`, join with `Join`, aggregate with `Sum`, `Count`, `Min`, `Max` and `Aggregate`. It works over in-memory collections (`IEnumerable<T>`), databases through EF Core (`IQueryable<T>`), XML, and async streams.",
      "### Declarative pipelines",
      "LINQ code says what you want rather than how to loop. A query like 'paid orders from 2026, grouped by customer, keeping customers who spent more than 1,000, sorted by spend' becomes a readable pipeline instead of nested loops with temporary dictionaries. Most operators are lazy: they build a pipeline and do no work until you enumerate, which is covered in the deferred execution topic.",
      "### Two syntaxes, one meaning",
      "Method syntax (`orders.Where(...).Select(...)`) is the most common and exposes every operator. Query syntax (`from o in orders where ... select ...`) is translated by the compiler into the same method calls and reads more naturally for joins, multiple `from` clauses and `let` bindings. Mix them freely; for example, wrap a query expression in parentheses and call `.ToList()`.",
      "### Using LINQ well",
      "Know the cost of what you call: `Count()` on a lazy sequence enumerates it, `OrderBy` sorts everything, `Contains` on a list is a linear search (use a `HashSet` for repeated lookups). Pick the operator that states your intent: `Any` for existence, `Single` when exactly one match is a rule, `MaxBy` instead of `OrderByDescending().First()`. On hot paths in performance-critical code, a plain loop can still beat LINQ, but each .NET release narrows the gap."
    ],
    examples: [
      c`
// Method syntax
var bigSpenders = orders
    .Where(o => o.PlacedAt.Year == 2026 && o.Status == OrderStatus.Paid)
    .GroupBy(o => o.CustomerId)
    .Select(g => new { CustomerId = g.Key, Spent = g.Sum(o => o.Total) })
    .Where(x => x.Spent > 1_000m)
    .OrderByDescending(x => x.Spent);

// Query syntax reads well for joins and grouping
var revenueByCountry =
    from o in orders
    join c in customers on o.CustomerId equals c.Id
    where o.Status == OrderStatus.Delivered
    group o by c.Country into byCountry
    select new { Country = byCountry.Key, Revenue = byCountry.Sum(o => o.Total) };
`,
      c`
// Select: one output per input
var summaries = orders.Select(o => new OrderSummary(o.Id, o.Lines.Count, o.Total));

// SelectMany: flatten every order's lines into one sequence
var bestSellers = orders
    .SelectMany(o => o.Lines)
    .GroupBy(l => l.Sku)
    .Select(g => (Sku: g.Key, Units: g.Sum(l => l.Quantity)))
    .OrderByDescending(x => x.Units)
    .Take(10);
`,
      c`
foreach (Order[] batch in pendingOrders.Chunk(100))     // carrier API takes 100 per call
    await carrier.CreateShipmentsAsync(batch, ct);

Order? biggest = orders.MaxBy(o => o.Total);
var firstOrderPerCustomer = orders.OrderBy(o => o.PlacedAt).DistinctBy(o => o.CustomerId);

// .NET 9
foreach (var (status, count) in orders.CountBy(o => o.Status))
    Console.WriteLine($"{status}: {count}");

var revenue = orders.AggregateBy(o => o.Country, seed: 0m, (sum, o) => sum + o.Total);

foreach (var (i, o) in todaysOrders.Index())
    Console.WriteLine($"{i + 1}. {o.Id}");

// .NET 10: an outer join in one call, instead of GroupJoin + SelectMany + DefaultIfEmpty
var customerOrders = customers.LeftJoin(orders,
    c => c.Id, o => o.CustomerId,
    (c, o) => new { c.Name, OrderId = o?.Id });   // o is null for a customer with no orders
`,
      c`
var latest = orders.OrderByDescending(o => o.PlacedAt).First();   // throws if there are none
var draft  = orders.FirstOrDefault(o => o.Status == OrderStatus.Draft);   // null if none

// Single: exactly one match is a business rule (emails are unique)
var account = accounts.Single(a => a.Email == email);         // throws on 0 or 2+
var coupon  = coupons.SingleOrDefault(c => c.Code == code);   // null on 0, throws on 2+

// .NET 6+: supply your own fallback
var rate = shippingRates.FirstOrDefault(r => r.Country == country, ShippingRate.Standard);
`,
      c`
IEnumerable<CartLine> lines = cart.GetLines();   // a lazy sequence

if (lines.Count() > 0) { }       // walks the entire sequence
if (lines.Any()) { }              // stops at the first element
bool hasFragile = lines.Any(l => l.IsFragile);

// On a List<T> or array, the Count / Length property is free and clearer
if (cart.LineList.Count > 0) { }

// In EF Core, Any() becomes EXISTS, which stops at the first matching row
bool hasOrders = await db.Orders.AnyAsync(o => o.CustomerId == customerId, ct);
`
    ]
  },

  'deferred-execution': {
    details: [
      "Most LINQ operators do not run when you call them. `orders.Where(o => o.Total > 100)` returns an object that remembers the source and the predicate; the filtering happens only when something enumerates the result with `foreach`, `ToList`, `Count`, `First` and so on. This is **deferred execution**, and it is what makes LINQ pipelines efficient and composable.",
      "### Streaming versus buffering",
      "Streaming operators pull one element from their source, process it and pass it on before pulling the next: `Where`, `Select`, `Take`, `Skip`, `SelectMany`, `Concat`. A pipeline made only of these uses constant memory, and with `Take` it can stop reading early, so it works even on a multi-gigabyte file or an infinite sequence. Buffering operators need to see every element before they can produce the first result: `OrderBy`, `GroupBy`, `Reverse`, `Distinct` (partially), `ToLookup`. They load the whole source into memory.",
      "### Re-evaluation",
      "Because the query is a recipe, enumerating it twice runs it twice. If the source is a database query, an HTTP call or a method with side effects, that work happens again each time, and if the source changed in between you may get different results. Analyzers and IDEs warn about 'possible multiple enumeration' for this reason.",
      "### Choosing when to materialise",
      "Call `ToList()` or `ToArray()` when you will enumerate the results more than once, when you need a stable snapshot, when you are about to leave the scope that owns the source (for example a `DbContext`), or when you want exceptions to surface at a predictable point. Keep queries lazy when you are building a pipeline that a caller will compose further, and when the data is too large to hold in memory."
    ],
    examples: [
      c`
var firstLargeOrders = File.ReadLines("orders-2026.csv")    // a 4 GB file
    .Skip(1)                                                  // header
    .Select(Order.ParseCsv)
    .Where(o => o.Total > 500m)
    .Take(3);                                                 // nothing has run yet

foreach (var o in firstLargeOrders)
    Console.WriteLine(o.Id);
// Lines flow through one at a time; reading stops after the third match
`,
      c`
var newest = File.ReadLines("orders-2026.csv")
    .Skip(1)
    .Select(Order.ParseCsv)
    .OrderByDescending(o => o.PlacedAt)   // must read ALL lines before yielding one
    .Take(10);

// For a top-N over a huge source, keep only N items in memory
var top = new PriorityQueue<Order, DateTimeOffset>();
foreach (var o in File.ReadLines("orders-2026.csv").Skip(1).Select(Order.ParseCsv))
{
    top.Enqueue(o, o.PlacedAt);
    if (top.Count > 10) top.Dequeue();    // drop the oldest of the 11
}
`,
      c`
// The predicate calls a remote billing service for each customer
IEnumerable<Customer> overdue = customers.Where(c => billing.HasOverdueInvoice(c.Id));

if (overdue.Any())                                                 // pass 1
{
    logger.LogWarning("{Count} customers are overdue", overdue.Count());   // pass 2
    foreach (var c in overdue)                                     // pass 3
        await reminders.SendAsync(c, ct);
}
// Up to 3 x N remote calls. Fix: .ToList() once, then reuse the list.
`,
      c`
List<Product> lowStock = products.Where(p => p.Stock < 5).ToList();   // snapshot now

products.Add(new Product("NEW-1", Stock: 0));
Console.WriteLine(lowStock.Count);              // unchanged: the snapshot is fixed

var lowStockQuery = products.Where(p => p.Stock < 5);   // a recipe, not results
products.Add(new Product("NEW-2", Stock: 1));
Console.WriteLine(lowStockQuery.Count());       // includes NEW-1 and NEW-2
`
    ]
  },

  'ienumerable-iqueryable': {
    details: [
      "`IEnumerable<T>` and `IQueryable<T>` offer the same LINQ operators, but they execute in completely different ways. LINQ to Objects (`IEnumerable<T>`) takes **delegates** and runs them in your process. LINQ providers such as EF Core (`IQueryable<T>`) take **expression trees**: data structures that describe the lambda, which the provider translates into another language, usually SQL.",
      "### Why it matters",
      "`db.Orders.Where(o => o.Total > 100)` on an `IQueryable` becomes a `WHERE` clause; the database uses its indexes and sends back only matching rows. The same lambda applied after the data is in memory makes the database send every row over the network first. The code looks identical; the static type of the sequence decides which overload of `Where` is called.",
      "### The switch point",
      "Anything that turns an `IQueryable` into an `IEnumerable` or a materialised collection ends the translated part of the query: `AsEnumerable()`, `ToList()`, `ToArray()`, iterating with `foreach`, or passing it to a method parameter typed as `IEnumerable<T>`. After that point, every operator runs in memory. Put filtering, sorting, paging and projection before the switch point so the database does them.",
      "### Translation limits",
      "Providers can translate only what they understand: operators, many `string` and `Math` methods, and functions mapped explicitly (`EF.Functions.Like`). Arbitrary C# methods cannot run inside SQL Server. Since EF Core 3, an untranslatable expression anywhere except the final projection throws an exception instead of silently loading the table. Use `ToQueryString()` or logging to see the SQL that a query produces."
    ],
    examples: [
      c`
IQueryable<Order> query = db.Orders
    .Where(o => o.Total > 100m && o.Status == OrderStatus.Paid);

Console.WriteLine(query.ToQueryString());
// SELECT [o].[Id], [o].[CustomerId], [o].[Status], [o].[Total]
// FROM [Orders] AS [o]
// WHERE [o].[Total] > 100.0 AND [o].[Status] = 1

var paid = await query.ToListAsync(ct);    // only matching rows cross the network
`,
      c`
var suspicious = db.Orders
    .Where(o => o.PlacedAt >= since && o.Total > 2_000m)   // translated to SQL
    .AsEnumerable()                                        // switch point
    .Where(o => fraudRules.IsSuspicious(o))                // your C# code, in memory
    .ToList();

// Fine here: SQL already narrowed millions of rows down to a few hundred
`,
      c`
// Bad: loads every order ever placed, then filters in memory
var slow = (await db.Orders.ToListAsync(ct))
    .Where(o => o.CustomerId == customerId)
    .Take(20);

// Good: the database filters, sorts and limits
var fast = await db.Orders
    .Where(o => o.CustomerId == customerId)
    .OrderByDescending(o => o.PlacedAt)
    .Take(20)
    .ToListAsync(ct);
`,
      c`
var matches = await db.Customers
    .Where(c => PhoneNumbers.Normalize(c.Phone) == phone)
    .ToListAsync(ct);
// InvalidOperationException: The LINQ expression 'DbSet<Customer>()
//   .Where(c => PhoneNumbers.Normalize(c.Phone) == __phone_0)' could not be translated...

// Fix: normalise the INPUT in C#, and store phone numbers already normalised
var normalized = PhoneNumbers.Normalize(phone);
var found = await db.Customers.Where(c => c.Phone == normalized).ToListAsync(ct);
`
    ]
  },

  'iterators-yield': {
    details: [
      "A method that contains `yield return` is an **iterator**. The compiler rewrites it into a state machine class implementing `IEnumerable<T>` and `IEnumerator<T>`. Each call to `MoveNext()` runs the method until the next `yield return`, hands that value to the caller, and pauses; the next `MoveNext()` resumes right after it. Local variables survive between calls because they become fields of the state machine.",
      "### Lazy by construction",
      "Calling an iterator method does not execute any of its body; it only creates the state machine. The code starts running when someone enumerates. That gives you streaming for free: an iterator that reads a file line by line, pages through an API or generates values on demand never needs to hold the whole result in memory, and the consumer can stop at any time.",
      "### The validation trap",
      "Because nothing runs until enumeration, argument checks inside an iterator are delayed too. An invalid argument surfaces when the result is first enumerated, possibly far away from the bad call. The standard fix is a public, non-iterator method that validates and then returns the result of a private iterator (often a local function).",
      "### Async streams",
      "`IAsyncEnumerable<T>` combines iterators with `async`/`await`: a method can `await` between `yield return`s, and consumers use `await foreach`. That is ideal for paging through HTTP APIs, reading database results as they arrive and streaming responses from ASP.NET Core. Use `[EnumeratorCancellation]` on the token parameter so cancellation passed via `WithCancellation` reaches the iterator."
    ],
    examples: [
      c`
static IEnumerable<Order> ReadOrders(string path)
{
    ArgumentException.ThrowIfNullOrEmpty(path);   // does NOT run when ReadOrders is called
    foreach (var line in File.ReadLines(path).Skip(1))
        yield return Order.ParseCsv(line);
}

var orders = ReadOrders("");      // no exception yet: only a state machine was created
Console.WriteLine("query built");
foreach (var o in orders) { }     // ArgumentException is thrown here instead
`,
      c`
// Bank statement file: header (HDR), lines, then a trailer (TRL) with totals
static IEnumerable<StatementLine> ReadStatement(TextReader reader)
{
    while (reader.ReadLine() is { } line)
    {
        if (line.StartsWith("HDR")) continue;
        if (line.StartsWith("TRL")) yield break;    // end of data: stop the sequence
        yield return StatementLine.Parse(line);
    }
}
`,
      c`
static IEnumerable<string> InvoiceNumbers(int year, int start = 1)
{
    for (int n = start; ; n++)                      // never ends on its own
        yield return $"INV-{year}-{n:D6}";
}

var next = InvoiceNumbers(2026, start: 418).Take(3).ToList();
// INV-2026-000418, INV-2026-000419, INV-2026-000420

static IEnumerable<TimeSpan> Backoff(TimeSpan first)
{
    for (var delay = first; ; delay *= 2) yield return delay;
}
foreach (var delay in Backoff(TimeSpan.FromMilliseconds(200)).Take(5))
    Console.WriteLine(delay.TotalMilliseconds);     // 200, 400, 800, 1600, 3200
`,
      c`
public static IEnumerable<Order[]> Batches(IEnumerable<Order> source, int size)
{
    ArgumentNullException.ThrowIfNull(source);             // runs immediately
    ArgumentOutOfRangeException.ThrowIfLessThan(size, 1);
    return Iterate(source, size);

    static IEnumerable<Order[]> Iterate(IEnumerable<Order> source, int size)
    {
        var batch = new List<Order>(size);
        foreach (var order in source)
        {
            batch.Add(order);
            if (batch.Count == size) { yield return batch.ToArray(); batch.Clear(); }
        }
        if (batch.Count > 0) yield return batch.ToArray();
    }
}
`,
      c`
public async IAsyncEnumerable<Product> GetAllProductsAsync(
    [EnumeratorCancellation] CancellationToken ct = default)
{
    string? cursor = null;
    do
    {
        var page = await http.GetFromJsonAsync<ProductPage>($"products?cursor={cursor}", ct);
        foreach (var p in page!.Items) yield return p;
        cursor = page.NextCursor;
    } while (cursor is not null);
}

// Indexing starts with the first page, long before the last one is fetched
await foreach (var product in catalog.GetAllProductsAsync(ct))
    await searchIndex.UpsertAsync(product, ct);
`
    ]
  },

  'extension-methods': {
    details: [
      "An extension method is a static method that can be called as if it were an instance method of another type. You write `public static string ToSlug(this string text)` in a static class, and callers write `name.ToSlug()`. The compiler rewrites the call to `StringExtensions.ToSlug(name)`; nothing about the original type changes, and the method can only use the type's public members.",
      "### How the compiler finds them",
      "Extension methods are in scope when their containing namespace is imported with `using` (or a global using). The compiler looks for applicable instance methods first and only considers extensions if none fit, so an instance method with the same signature always wins. This is also how libraries add fluent APIs to framework types: `services.AddDbContext(...)` and `app.MapGet(...)` are extension methods on `IServiceCollection` and `IEndpointRouteBuilder`.",
      "### LINQ and interfaces",
      "Extension methods on interfaces give every implementation the same rich behaviour without a base class. All of LINQ is extension methods on `IEnumerable<T>` and `IQueryable<T>`; any type that implements the interface gets `Where`, `Select` and friends automatically. You can add domain-specific query operators the same way.",
      "### C# 14 extension members",
      "C# 14 introduces `extension` blocks that group extensions for one receiver type and add new kinds of members: extension properties, static extension methods and operators. Existing `this` extension methods keep working and are binary compatible. Use extensions for discoverable helpers, adapters and registration methods; avoid them for behaviour a reader would never expect, such as hidden I/O, or for logic that really belongs in the type itself."
    ],
    examples: [
      c`
namespace Shop.Common;

public static partial class StringExtensions      // static, non-nested, non-generic
{
    public static string ToSlug(this string text) =>
        NonAlphanumeric().Replace(text.Trim().ToLowerInvariant(), "-").Trim('-');

    [GeneratedRegex("[^a-z0-9]+")]
    private static partial Regex NonAlphanumeric();
}

// Elsewhere:
//   using Shop.Common;
//   var url = $"/products/{product.Name.ToSlug()}";   // "Burr Grinder Pro" -> "burr-grinder-pro"
`,
      c`
// These two lines compile to the same IL
var paid1 = orders.Where(o => o.IsPaid).Select(o => o.Total);
var paid2 = Enumerable.Select(Enumerable.Where(orders, o => o.IsPaid), o => o.Total);

// So your own query operators look exactly like LINQ
public static class OrderQueries
{
    public static IEnumerable<Order> PlacedIn(this IEnumerable<Order> orders, int year, int month) =>
        orders.Where(o => o.PlacedAt.Year == year && o.PlacedAt.Month == month);
}

decimal december = orders.PlacedIn(2026, 12).Sum(o => o.Total);
`,
      c`
public sealed class Money(decimal amount)
{
    public decimal Amount => amount;
    public string Format() => $"{amount:N2}";
}

public static class MoneyExtensions
{
    public static string Format(this Money m) => "never called";        // same signature: loses
    public static string Format(this Money m, string currency) =>        // different: used
        $"{m.Format()} {currency}";
}

Console.WriteLine(new Money(12.5m).Format());        // 12.50     (instance method)
Console.WriteLine(new Money(12.5m).Format("EUR"));   // 12.50 EUR (extension)
`,
      c`
public static class OrderExtensions
{
    extension(Order order)                      // C# 14 extension block
    {
        public bool IsHighValue => order.Total >= 1_000m;        // extension property
        public bool ShipsTo(string country) =>
            order.Lines.All(l => l.AllowedCountries.Contains(country));
    }

    extension(IEnumerable<Order> orders)
    {
        public decimal Revenue => orders.Sum(o => o.Total);
    }
}

if (order.IsHighValue) await fraudReview.QueueAsync(order, ct);
Console.WriteLine(todaysOrders.Revenue);
`,
      c`
// Good: a discoverable, obvious registration helper
builder.Services.AddShopPayments(builder.Configuration);

public static class PaymentsServiceCollectionExtensions
{
    public static IServiceCollection AddShopPayments(
        this IServiceCollection services, IConfiguration config)
    {
        services.Configure<StripeOptions>(config.GetSection("Stripe"));
        services.AddHttpClient<IPaymentGateway, StripeGateway>();
        return services;
    }
}

// Bad: looks like a cheap property read, secretly queries the database
// public static decimal Balance(this Customer c) => new ShopDb().Payments.Where(...).Sum(...);
`
    ]
  },

  'pattern-matching': {
    details: [
      "Pattern matching lets you test a value against a shape and pull data out of it in one step. Patterns appear after `is`, in `switch` statement cases and in switch expression arms. Since C# 7 the language has added a new kind of pattern almost every release, and together they replace most chains of type checks, casts and null checks.",
      "### The pattern kinds",
      "**Type patterns** test the runtime type and bind a typed variable. **Constant** and **relational** patterns compare with values and ranges. **Property patterns** inspect members, including nested members with dot syntax (C# 10). **Positional patterns** use a type's `Deconstruct` method, so they suit records and tuples. **List patterns** (C# 11) match arrays, lists and spans by their elements, with `..` for 'any number of elements' and optional slices. **`var`** and the discard `_` match anything.",
      "### Combining patterns",
      "`and`, `or` and `not` combine patterns, with parentheses for grouping, so `is not null`, `is >= 0 and < 100` and `is OrderStatus.Paid or OrderStatus.Shipped` read like plain language. Unlike `!=`, `is not null` cannot be redefined by an overloaded operator, which makes it the most reliable null check.",
      "### Why it improves code",
      "The compiler knows which variables a pattern binds and when they are definitely assigned, so you cannot accidentally use one on a path where the match failed. In switch expressions it also checks for unreachable arms and missing cases. The result is code that states business rules declaratively: 'a paid order over 100 euros shipping to the Netherlands from a gold customer' becomes one readable pattern."
    ],
    examples: [
      c`
bool QualifiesForFreeExpress(Order order) => order is
{
    Status: OrderStatus.Paid,
    Total: > 100m,
    ShippingAddress.Country: "NL" or "BE",     // nested member (C# 10)
    Customer.Tier: CustomerTier.Gold
};
`,
      c`
public readonly record struct GeoPoint(double Lat, double Lng);   // has Deconstruct

string DeliveryZone(GeoPoint p) => p switch
{
    (0, 0)                                   => "missing coordinates",   // common bad data
    (> 50.7 and < 53.6, > 3.3 and < 7.3)    => "Netherlands",
    var (lat, _) when lat < 0               => "southern hemisphere",
    _                                        => "international"
};
`,
      c`
// Commands typed into an internal ops chat bot
string Handle(string[] args) => args switch
{
    []                              => "usage: refund <orderId> [amount] | status <ids...>",
    ["refund", var id]              => Refund(id, amount: null),
    ["refund", var id, var amount]  => Refund(id, decimal.Parse(amount)),
    ["status", .. var ids] when ids.Length > 0 => string.Join(", ", ids.Select(Status)),
    [var command, ..]               => $"unknown command '{command}'"
};
`,
      c`
if (order is not null and { Status: not (OrderStatus.Cancelled or OrderStatus.Refunded) })
    await notifier.SendUpdateAsync(order, ct);

bool IsSupportHours(DateTimeOffset t) =>
    t.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday) && t.Hour is >= 9 and < 18;

if (request.Body is not { Length: > 0 })
    return Results.BadRequest("Empty payload");
`,
      c`
var today = DateOnly.FromDateTime(DateTime.UtcNow);

if (payment is CardPayment { Last4: var last4, ExpiresOn: var expires } && expires < today)
    await mailer.SendAsync(customer.Email, "Card expired",
        $"Your card ending in {last4} has expired.");

// 'is not' with a declaration: cached is assigned on the path where the test fails
if (await cache.GetAsync<Product>(key) is not { } cached)
    return await LoadAndCacheAsync(key);
return cached;
`
    ]
  },

  'records-immutability': {
    details: [
      "A **record** is a type whose identity is its data. The compiler generates value-based equality, a readable `ToString`, a copy constructor for `with` expressions, and, for positional records, a constructor, properties and `Deconstruct`. `record` (or `record class`) is a reference type; `record struct` is a value type.",
      "### Immutability by default",
      "Positional record classes create `init`-only properties, so after construction the object cannot change; you create modified copies with `with`. Immutable objects are easy to reason about: they can be shared between threads without locks, used safely as dictionary keys, cached, and passed to other code without fear that it will alter them. Note that positional `record struct` properties are mutable unless you write `readonly record struct`.",
      "### Shallow semantics",
      "Two details catch people out. `with` makes a **shallow** copy: a list property in the copy refers to the same list as the original. And generated equality compares each member with its own `Equals`, so collection members compare by reference: two records with different `List<T>` instances containing the same items are not equal. Use immutable collections and, if you need structural equality over a collection, write `Equals` and `GetHashCode` yourself.",
      "### Records in practice",
      "Records are the natural shape for DTOs and API contracts, commands and events, query results, configuration snapshots and value objects such as `Money` or `Address`. Entities with identity and lifecycles (an `Order` that changes status over time) are usually classes. You can still add methods, computed properties and validation to a record; just make sure the validation cannot be bypassed by `with`."
    ],
    examples: [
      c`
public sealed record Money(decimal Amount, string Currency);
public sealed record ShippingQuote(string Carrier, Money Price, int DaysToDeliver);

var quote = new ShippingQuote("PostNL", new Money(6.95m, "EUR"), 2);

Console.WriteLine(quote);
// ShippingQuote { Carrier = PostNL, Price = Money { Amount = 6.95, Currency = EUR }, DaysToDeliver = 2 }

var (carrier, price, days) = quote;     // generated Deconstruct
// quote.DaysToDeliver = 1;             // error CS8852: init-only property
`,
      c`
var original = new Cart("cus_1", ["BEANS-1KG"]);
var copy = original with { CustomerId = "cus_2" };   // a new Cart with one change

copy.Skus.Add("FILTER-100");
Console.WriteLine(original.Skus.Count);   // 2: the list is shared, not copied

var independent = original with { Skus = [.. original.Skus] };   // copy it yourself

public sealed record Cart(string CustomerId, List<string> Skus);
`,
      c`
var a = new Cart("cus_1", ["BEANS-1KG"]);
var b = new Cart("cus_1", ["BEANS-1KG"]);
Console.WriteLine(a == b);    // False: two different List instances

var p1 = new Price("BEANS-1KG", 18.90m);
var p2 = new Price("BEANS-1KG", 18.90m);
Console.WriteLine(p1 == p2);  // True: every member is a simple value

public sealed record Cart(string CustomerId, List<string> Skus);
public sealed record Price(string Sku, decimal Amount);
`,
      c`
using System.Collections.Immutable;

var empty = new Basket("cus_1", []);
var withBeans = empty.Add("BEANS-1KG");
var withFilter = withBeans.Add("FILTER-100");

Console.WriteLine(withBeans.Skus.Length);    // 1: never changes
Console.WriteLine(withFilter.Skus.Length);   // 2

public sealed record Basket(string CustomerId, ImmutableArray<string> Skus)
{
    public Basket Add(string sku) => this with { Skus = Skus.Add(sku) };
}
`,
      c`
public sealed record Money(decimal Amount, string Currency)
{
    // get-only (no init): a 'with' expression cannot skip this check
    public decimal Amount { get; } = Amount >= 0
        ? Amount
        : throw new ArgumentOutOfRangeException(nameof(Amount), "Money cannot be negative");

    public string Currency { get; } = Currency is { Length: 3 }
        ? Currency.ToUpperInvariant()
        : throw new ArgumentException("Use a 3-letter ISO code", nameof(Currency));
}

var price = new Money(18.90m, "eur");      // Currency becomes "EUR"
// new Money(-1m, "EUR")                   // ArgumentOutOfRangeException
`
    ]
  },

  'equality': {
    details: [
      "'Are these two the same?' has two possible meanings. **Reference equality** asks whether two variables point to the same object. **Value equality** asks whether two objects represent the same value. Classes default to reference equality, structs default to value equality (via a slow reflection-based `ValueType.Equals`), and records generate fast value equality.",
      "### The contract",
      "`Equals` must be reflexive, symmetric and transitive, and **equal objects must return equal hash codes**. Hash-based collections (`Dictionary`, `HashSet`, `ConcurrentDictionary`, LINQ's `Distinct` and `GroupBy`) first use the hash code to pick a bucket and then call `Equals`. If equal objects produce different hash codes, lookups search the wrong bucket and fail. The reverse is allowed: different objects may share a hash code, which only costs some performance.",
      "### Implementing it properly",
      "When you implement value equality by hand: implement `IEquatable<T>` (a strongly typed `Equals` with no boxing or casting), override `Equals(object)` to call it, override `GetHashCode` using `HashCode.Combine` over the same members, and add `==` and `!=` operators so all four agree. For structs this is especially worthwhile, because the default implementation uses reflection.",
      "### Mutability and comparers",
      "Never let a hash code depend on state that can change while the object is inside a hash-based collection; base it on an immutable id or make the type immutable. When equality depends on context (case-insensitive SKUs, comparing customers by email), pass an `IEqualityComparer<T>` to the collection instead of changing the type's own `Equals`. And remember that records do all of this for you."
    ],
    examples: [
      c`
// Broken: Equals is overridden, GetHashCode is not
public sealed class ProductKey(string sku)
{
    public string Sku { get; } = sku;
    public override bool Equals(object? obj) => obj is ProductKey k && k.Sku == Sku;
}

var stock = new Dictionary<ProductKey, int> { [new ProductKey("BEANS-1KG")] = 140 };
Console.WriteLine(stock.ContainsKey(new ProductKey("BEANS-1KG")));   // False (almost always)
// The two equal keys produced different hash codes, so the lookup checked the wrong bucket.
// The compiler even warns: CS0659 overrides Equals but not GetHashCode.
`,
      c`
public sealed class Sku : IEquatable<Sku>
{
    public Sku(string value) => Value = value.Trim().ToUpperInvariant();
    public string Value { get; }

    public bool Equals(Sku? other) => other is not null && Value == other.Value;
    public override bool Equals(object? obj) => Equals(obj as Sku);
    public override int GetHashCode() => Value.GetHashCode();

    public static bool operator ==(Sku? a, Sku? b) => a is null ? b is null : a.Equals(b);
    public static bool operator !=(Sku? a, Sku? b) => !(a == b);
}

Console.WriteLine(new Sku("beans-1kg ") == new Sku("BEANS-1KG"));   // True
`,
      c`
public readonly struct StockKey(string sku, string warehouse, DateOnly day)
    : IEquatable<StockKey>
{
    public string Sku { get; } = sku;
    public string Warehouse { get; } = warehouse;
    public DateOnly Day { get; } = day;

    public bool Equals(StockKey other) =>
        Sku == other.Sku && Warehouse == other.Warehouse && Day == other.Day;

    public override bool Equals(object? obj) => obj is StockKey other && Equals(other);
    public override int GetHashCode() => HashCode.Combine(Sku, Warehouse, Day);
}
`,
      c`
var seen = new HashSet<CartLine>();
var line = new CartLine { Sku = "BEANS-1KG", Quantity = 1 };
seen.Add(line);

line.Quantity = 2;                        // its hash code changes while inside the set
Console.WriteLine(seen.Contains(line));   // False: it sits in the bucket for the OLD hash
seen.Add(line);
Console.WriteLine(seen.Count);            // 2: the same object is now in the set twice

// A record with settable properties: equality and hashing use every property
public sealed record CartLine
{
    public string Sku { get; set; } = "";
    public int Quantity { get; set; }
}
`,
      c`
// One line replaces everything in the previous examples
public readonly record struct StockKey(string Sku, string Warehouse, DateOnly Day);

// Generated: Equals(object), Equals(StockKey), GetHashCode, ==, !=, ToString, Deconstruct
var counts = new Dictionary<StockKey, int>
{
    [new("BEANS-1KG", "AMS-1", new(2026, 12, 8))] = 140
};
Console.WriteLine(counts[new("BEANS-1KG", "AMS-1", new(2026, 12, 8))]);   // 140
`
    ]
  },

  'operator-overloading': {
    details: [
      "Operator overloading lets your own types work with `+`, `-`, `*`, `==`, `<` and the other operators, so domain values read like built-in numbers: `subtotal + shipping` for money, `start + duration` for time, `vector * scale` for geometry. An operator is just a `public static` method with a special name; the compiler turns `a + b` into a call to it.",
      "### Rules the compiler enforces",
      "At least one parameter must be the containing type. Some operators must be defined in pairs: `==` with `!=`, `<` with `>`, `<=` with `>=`, and `true` with `false`. If you define `==`, also override `Equals` and `GetHashCode` so that all the ways of comparing agree (records do this automatically). Compound assignment such as `+=` traditionally uses your `+` and assigns the result; C# 14 lets you define `+=` directly as an instance operator that mutates in place, which avoids allocating a new object for mutable types.",
      "### Conversions",
      "User-defined conversions turn one type into another. An `implicit` conversion happens automatically, so it must never throw and never lose information (a strongly typed `OrderId` converting to `long`). An `explicit` conversion requires a cast and is the right choice when the conversion can fail or lose precision (a `long` that must be validated before it becomes an `OrderId`).",
      "### Use them sparingly",
      "Overload an operator only when its meaning is obvious to every reader and matches its mathematical meaning. Adding two `Money` values is clear; adding a product to a cart with `+` is not (does it mutate? does it return a new cart?), and a named method like `Add` says exactly what happens. Generic math interfaces (`IAdditionOperators<TSelf, TOther, TResult>`) let your types participate in generic numeric code."
    ],
    examples: [
      c`
public readonly record struct Money(decimal Amount, string Currency)
{
    public static Money operator +(Money a, Money b) =>
        a with { Amount = Same(a, b).Amount + b.Amount };

    public static Money operator *(Money m, int quantity) =>
        m with { Amount = m.Amount * quantity };

    // < and > must be defined together
    public static bool operator <(Money a, Money b) => Same(a, b).Amount < b.Amount;
    public static bool operator >(Money a, Money b) => Same(a, b).Amount > b.Amount;

    private static Money Same(Money a, Money b) => a.Currency == b.Currency
        ? a : throw new InvalidOperationException($"{a.Currency} vs {b.Currency}");
}

var total = new Money(18.90m, "EUR") * 2 + new Money(4.95m, "EUR");   // 42.75 EUR
// == and != come from the record struct
`,
      c`
public readonly record struct OrderId(long Value)
{
    // Always safe, no information lost: implicit
    public static implicit operator long(OrderId id) => id.Value;

    // Can fail validation: explicit, so the caller must write a cast
    public static explicit operator OrderId(long value) =>
        value > 0 ? new OrderId(value) : throw new ArgumentOutOfRangeException(nameof(value));
}

OrderId id = (OrderId)1042;   // the cast acknowledges it may throw
long raw = id;                // no cast needed
`,
      c`
public sealed class RevenueCounter
{
    public decimal Total { get; private set; }
    public int Orders { get; private set; }

    // C# 14: an instance compound assignment operator updates this object in place
    public void operator +=(Order order)
    {
        Total += order.Total;
        Orders++;
    }
}

var today = new RevenueCounter();
foreach (var order in todaysOrders) today += order;   // no new objects allocated
Console.WriteLine($"{today.Orders} orders, {today.Total:N2}");
`,
      c`
// Obvious: money + money, date + duration
Money total = subtotal + shipping;
DateTimeOffset due = invoiceDate + TimeSpan.FromDays(30);

// Surprising: what does cart + product return? Does it change cart?
// cart = cart + espresso;

// A named method says exactly what happens
cart.Add(espresso, quantity: 1);
`
    ]
  },

  'attributes-reflection': {
    details: [
      "**Attributes** attach declarative metadata to code: `[Required]` on a property, `[HttpGet]` on an action, `[JsonPropertyName(\"tag_name\")]` on a field. They do nothing by themselves; they are stored in the assembly's metadata, and other code (frameworks, serializers, analyzers, source generators) reads them and changes its behaviour accordingly.",
      "### Reflection",
      "**Reflection** is the API for inspecting that metadata at run time: listing types in an assembly, reading properties and their attributes, creating instances and invoking methods by name. It powers ASP.NET Core model binding, DI containers, ORMs, test frameworks and serializers. Reflection is flexible but slow compared with normal calls (lookups and `Invoke` cost far more and often allocate), so frameworks cache what they discover or compile it into delegates.",
      "### Trimming and Native AOT",
      "When an app is trimmed or compiled with Native AOT, the toolchain removes code that nothing references statically. Reflection-based access to members chosen at run time can then fail with missing members. The `[DynamicallyAccessedMembers]` and `[RequiresUnreferencedCode]` attributes tell the trimmer what to keep or warn about. The modern alternative is **source generators**: they read attributes at compile time and generate ordinary code, so there is no run-time reflection at all (System.Text.Json, `[LoggerMessage]`, `[GeneratedRegex]`, configuration binding).",
      "### Writing your own attributes",
      "Derive from `Attribute`, name the class with an `Attribute` suffix, use `[AttributeUsage]` to state where it may appear and whether it can repeat, and keep its arguments to compile-time constants, `typeof` expressions and arrays of those. Since C# 11 attributes can be generic, which replaces `typeof(...)` arguments with type-checked type parameters."
    ],
    examples: [
      c`
[AttributeUsage(AttributeTargets.Property, AllowMultiple = false)]
public sealed class SensitiveAttribute(string category = "PII") : Attribute
{
    public string Category { get; } = category;
}

public sealed class Customer
{
    public int Id { get; init; }
    [Sensitive] public string Email { get; init; } = "";
    [Sensitive("PCI")] public string? CardLast4 { get; init; }
    public string Country { get; init; } = "";
}
`,
      c`
// Mask sensitive properties before writing an audit entry
static Dictionary<string, object?> ToAuditRecord(object entity) =>
    entity.GetType().GetProperties()
        .ToDictionary(
            p => p.Name,
            p => p.GetCustomAttribute<SensitiveAttribute>() is null ? p.GetValue(entity) : "***");

var customer = new Customer { Id = 42, Email = "li@example.com", CardLast4 = "4242", Country = "SG" };
Console.WriteLine(JsonSerializer.Serialize(ToAuditRecord(customer)));
// {"Id":42,"Email":"***","CardLast4":"***","Country":"SG"}
`,
      c`
// Direct call: about a nanosecond. MethodInfo.Invoke: much slower, and it allocates
MethodInfo calculate = typeof(PriceCalculator).GetMethod("Calculate")!;
var price = (decimal)calculate.Invoke(calculator, [order])!;

// Trimming / Native AOT may remove a constructor nobody calls directly.
// This annotation tells the trimmer to keep it for whatever Type is passed in:
static object? CreatePlugin(
    [DynamicallyAccessedMembers(DynamicallyAccessedMemberTypes.PublicParameterlessConstructor)]
    Type pluginType) => Activator.CreateInstance(pluginType);
`,
      c`
// Reflect once per type, then reuse: a static generic class is a per-type cache
static class AuditMetadata<T>
{
    public static readonly PropertyInfo[] Visible = typeof(T).GetProperties()
        .Where(p => p.GetCustomAttribute<SensitiveAttribute>() is null)
        .ToArray();
}

// Or avoid run-time reflection entirely: System.Text.Json's source generator
// writes the serialization code at compile time (AOT and trimming safe)
[JsonSerializable(typeof(Customer))]
internal partial class AuditJsonContext : JsonSerializerContext { }

// string json = JsonSerializer.Serialize(customer, AuditJsonContext.Default.Customer);
`,
      c`
public interface IValidationRule { string? Check(object? value); }
public sealed class EmailRule : IValidationRule { public string? Check(object? v) => null; }

// Before C# 11: [Validate(typeof(EmailRule))] with no compile-time check on the type
[AttributeUsage(AttributeTargets.Property, AllowMultiple = true)]
public sealed class ValidateAttribute<TRule> : Attribute where TRule : IValidationRule, new() { }

public sealed class SignupRequest
{
    [Validate<EmailRule>]
    public required string Email { get; init; }
}
// [Validate<string>] does not compile: string is not an IValidationRule
`
    ]
  },

  'modern-syntax': {
    details: [
      "Recent C# versions added many small features that remove boilerplate. None of them changes what your program can do; they change how much code you need to say it, and they make intent clearer. Modern codebases use them heavily, so recognising them is essential for reading code written since about 2021.",
      "### Less ceremony when creating things",
      "**Collection expressions** (C# 12) give one syntax, `[a, b, ..others]`, for arrays, lists, spans, immutable collections and any type that opts in, and the compiler picks the most efficient construction. **Target-typed `new`** omits the type when it is already known from the left side or the parameter. **Primary constructors** put constructor parameters on the type declaration, ideal for dependency injection.",
      "### Fewer names to invent",
      "**Type aliases** (`using X = ...;`) can now alias any type, including tuples and arrays, which gives a meaningful name to a structural type without creating a new one. **File-local types** (`file class`) exist only within one source file, so helper types and source-generator output never collide with names elsewhere.",
      "### Safer, shorter statements",
      "**`params` collections** (C# 13) let variadic methods take spans or collection interfaces, removing hidden array allocations. **Null-conditional assignment** (C# 14) assigns only when the receiver is not null. Together with features covered in other topics (records, `required`, the `field` keyword, pattern matching, raw strings) they let C# express intent with very little noise. Your IDE and `dotnet format` can apply many of them automatically."
    ],
    examples: [
      c`
int[] pageSizes = [10, 25, 50, 100];
List<string> tags = ["coffee", "beans"];
ReadOnlySpan<byte> pngSignature = [0x89, 0x50, 0x4E, 0x47];   // no heap allocation
ImmutableArray<string> euCountries = ["NL", "BE", "DE"];

string[] homepage = ["BEANS-1KG", .. bestSellers, .. newArrivals];   // spread
List<Order> none = [];
`,
      c`
public sealed class InvoiceNumberGenerator(TimeProvider clock, IOptions<InvoiceOptions> options)
{
    public string Next(int sequence) =>
        $"{options.Value.Prefix}-{clock.GetUtcNow():yyyy}-{sequence:D6}";
}

public readonly struct Percentage(decimal value)
{
    public decimal Value { get; } = value is >= 0 and <= 100
        ? value
        : throw new ArgumentOutOfRangeException(nameof(value));

    public decimal Of(decimal amount) => amount * Value / 100m;
}
`,
      c`
private readonly Dictionary<string, List<OrderLine>> _linesBySku = new();

Order order = new() { CustomerId = "cus_1" };
HttpClient http = new() { Timeout = TimeSpan.FromSeconds(10) };

// The parameter type is known, so new() is enough
await priceRepository.SaveAsync(new() { Sku = "BEANS-1KG", Price = 18.90m }, ct);
`,
      c`
using GeoPoint = (double Lat, double Lng);
using StockLevels = System.Collections.Generic.Dictionary<string, int>;

GeoPoint warehouse = (52.37, 4.89);
StockLevels levels = new() { ["BEANS-1KG"] = 140 };

static double DistanceKm(GeoPoint a, GeoPoint b)
{
    const double R = 6371;
    double dLat = double.DegreesToRadians(b.Lat - a.Lat);
    double dLng = double.DegreesToRadians(b.Lng - a.Lng);
    double h = Math.Pow(Math.Sin(dLat / 2), 2) + Math.Cos(double.DegreesToRadians(a.Lat))
             * Math.Cos(double.DegreesToRadians(b.Lat)) * Math.Pow(Math.Sin(dLng / 2), 2);
    return 2 * R * Math.Asin(Math.Sqrt(h));
}
`,
      c`
// C# 13: params with a span, so the call allocates no array
static void Notify(Order order, params ReadOnlySpan<string> channels)
{
    foreach (var channel in channels)
        Console.WriteLine($"{order.Id} -> {channel}");
}
Notify(order, "email", "sms");

// C# 14: assign only when the receiver is not null
order.Customer?.LastOrderAt = DateTimeOffset.UtcNow;
`,
      c`
// OrderEndpoints.cs
public static class OrderEndpoints
{
    public static void Map(WebApplication app) =>
        app.MapPost("/orders", (CreateOrder request) => OrderRules.Check(request));
}

// Visible only in this file: no clash with any other OrderRules in the project
file static class OrderRules
{
    public static IResult Check(CreateOrder request) => request.Lines.Count == 0
        ? Results.BadRequest("An order needs at least one line")
        : Results.Accepted();
}
`
    ]
  }
});
