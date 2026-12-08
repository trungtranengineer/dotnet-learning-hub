DN.track({
  id: 'csharp-intermediate',
  title: 'Intermediate C#',
  ns: 'CSharp.Intermediate',
  stage: 'Language mastery',
  blurb: 'Generics, delegates, LINQ, iterators, pattern matching, equality and reflection: the features that separate reading C# from writing idiomatic C#.',
  topics: [
    {
      id: 'generics',
      title: 'Generics',
      level: 2,
      tags: ['generics', 'constraints', 'type safety'],
      summary: 'Generics let you write a type or method once and use it with any type, keeping full type safety and avoiding boxing. `List<T>` and `Dictionary<TKey, TValue>` are generic.',
      points: [
        'Constraints narrow what `T` can be: `where T : class`, `struct`, `new()`, `notnull`, `unmanaged`, a base class or an interface.',
        '`default(T)` (or just `default`) gives null for reference types and zero for value types.',
        'The runtime shares one compiled copy for all reference-type arguments, and generates specialised code for each value type, so `List<int>` never boxes.',
        'Generic methods infer type arguments from parameters: `Max(3, 7)` needs no `<int>`.',
        'C# 13 adds the `allows ref struct` anti-constraint so `T` can be a span type.'
      ],
      code: [{ src: c`
public sealed class Result<T>
{
    private Result(T? value, string? error) { Value = value; Error = error; }
    public T? Value { get; }
    public string? Error { get; }
    public bool IsSuccess => Error is null;

    public static Result<T> Ok(T value) => new(value, null);
    public static Result<T> Fail(string error) => new(default, error);
}

public static T Max<T>(T a, T b) where T : IComparable<T> =>
    a.CompareTo(b) >= 0 ? a : b;

public interface IRepository<TEntity, in TKey>
    where TEntity : class, IEntity<TKey>
    where TKey : notnull
{
    Task<TEntity?> GetAsync(TKey id, CancellationToken ct = default);
}

var r = Result<int>.Ok(42);
var bigger = Max(3, 7);           // T inferred as int
var later = Max("apple", "pear");  // T inferred as string
` }],
      qa: [
        ['Why is List<int> faster than ArrayList for integers?', 'List<int> stores ints directly with specialised code; ArrayList stores object, so every int is boxed and unboxed.'],
        ['What does the where T : new() constraint allow?', 'Calling `new T()` inside the generic code, because T must have a public parameterless constructor.']
      ],
      related: ['variance', 'generic-math', 'boxing-allocations']
    },
    {
      id: 'variance',
      title: 'Covariance and contravariance',
      level: 3,
      tags: ['variance', 'in', 'out', 'generics'],
      summary: 'Variance says when a generic type built with a derived type can be used as one built with its base type. `out T` (covariant) works for producers, `in T` (contravariant) for consumers.',
      points: [
        '`IEnumerable<out T>` is covariant: an `IEnumerable<string>` can be used as an `IEnumerable<object>`.',
        '`Action<in T>` and `IComparer<in T>` are contravariant: an `Action<object>` can be used where an `Action<string>` is expected.',
        'Variance only applies to interfaces and delegates, and only for reference types.',
        '`List<T>` is invariant because it both reads and writes `T`.',
        'Arrays are covariant for historical reasons, which can throw `ArrayTypeMismatchException` at run time.'
      ],
      code: [{ src: c`
IEnumerable<string> names = ["Ana", "Bao"];
IEnumerable<object> objects = names;          // covariance (out T)

Action<object> logAnything = o => Console.WriteLine(o);
Action<string> logString = logAnything;        // contravariance (in T)

IComparer<Payment> byAmount = Comparer<Payment>.Create((a, b) => a.Amount.CompareTo(b.Amount));
List<CardPayment> cardPayments = [new(49.90m, "Visa"), new(12.00m, "Amex")];
cardPayments.Sort(byAmount);                   // IComparer<Payment> used as IComparer<CardPayment>

object[] arr = new string[1];
// arr[0] = 42;   // compiles, throws ArrayTypeMismatchException at run time

public interface IProducer<out T> { T Produce(); }
public interface IConsumer<in T> { void Consume(T item); }

public record Payment(decimal Amount);
public record CardPayment(decimal Amount, string Network) : Payment(Amount);
` }],
      tip: 'Remember it by direction: `out` means T only comes out of the API (return values), `in` means T only goes in (parameters).',
      qa: [['Why is List<T> invariant while IEnumerable<T> is covariant?', 'List<T> accepts T as input (Add), so treating List<string> as List<object> would allow adding non-strings. IEnumerable<T> only returns T, so it is safe.']],
      related: ['generics', 'delegates-lambdas']
    },
    {
      id: 'delegates-lambdas',
      title: 'Delegates, lambdas and closures',
      level: 2,
      tags: ['delegate', 'func', 'action', 'lambda'],
      summary: 'A delegate is a type-safe reference to a method. `Func<...>` returns a value, `Action<...>` returns void. Lambdas (`x => x * 2`) create delegates inline and can capture surrounding variables.',
      points: [
        'Captured variables are shared, not copied: the lambda sees later changes, and the variable lives as long as the delegate.',
        'A `static` lambda (`static x => x * 2`) cannot capture anything, which prevents accidental allocations.',
        'Delegates are multicast: `+=` chains several methods, and all of them run on invoke.',
        'Local functions are often clearer than lambdas for helper logic and do not allocate unless converted to a delegate.',
        'Lambdas can have default parameter values (C# 12) and attributes.'
      ],
      code: [{ src: c`
Func<int, int, int> add = (a, b) => a + b;
Action<string> log = msg => Console.WriteLine($"[{DateTime.Now:T}] {msg}");
Predicate<int> isEven = static n => n % 2 == 0;

int threshold = 10;
Func<int, bool> above = n => n > threshold;   // captures threshold
threshold = 100;
Console.WriteLine(above(50));                  // False: sees the new value

// Higher-order function: takes a delegate
static IEnumerable<T> Repeat<T>(Func<T> op, int times)
{
    for (int i = 0; i < times; i++) yield return op();
}

// Local function instead of a lambda
static int Fibonacci(int n)
{
    return Fib(n);
    static int Fib(int k) => k < 2 ? k : Fib(k - 1) + Fib(k - 2);
}

var greet = (string name = "friend") => $"Hi {name}";   // C# 12 default parameter
` }],
      warn: 'Capturing a loop variable in a `for` loop shares one variable across all lambdas. `foreach` creates a fresh variable each iteration since C# 5, but `for` does not.',
      qa: [
        ['What is a closure?', 'A lambda or local function that captures variables from its enclosing scope. The compiler hoists those variables into a hidden class so they outlive the method.'],
        ['What is the difference between Func and Action?', 'Func delegates return a value (the last type argument). Action delegates return void.']
      ],
      related: ['events', 'linq', 'strategy']
    },
    {
      id: 'events',
      title: 'Events',
      level: 2,
      tags: ['event', 'eventhandler', 'observer'],
      summary: 'An `event` is a delegate field that outsiders can only subscribe to (`+=`) or unsubscribe from (`-=`). Only the declaring class can raise it.',
      points: [
        'Follow the convention `EventHandler<TEventArgs>` with `(object? sender, TEventArgs e)`.',
        'Raise safely with `Changed?.Invoke(this, args)` so a missing subscriber is not a null reference.',
        'Subscribers are kept alive by the publisher. Unsubscribe from long-lived publishers or you leak memory.',
        'Event handlers run synchronously on the raising thread. An exception in one stops the rest.',
        'For async or cross-process notifications, use channels, `IObservable<T>` or a message bus instead.'
      ],
      code: [{ src: c`
public sealed class PriceChangedEventArgs(decimal oldPrice, decimal newPrice) : EventArgs
{
    public decimal OldPrice { get; } = oldPrice;
    public decimal NewPrice { get; } = newPrice;
}

public class Product
{
    private decimal _price;
    public event EventHandler<PriceChangedEventArgs>? PriceChanged;

    public decimal Price
    {
        get => _price;
        set
        {
            if (value == _price) return;
            var old = _price;
            _price = value;
            PriceChanged?.Invoke(this, new PriceChangedEventArgs(old, value));
        }
    }
}

var mug = new Product();
EventHandler<PriceChangedEventArgs> handler = (s, e) =>
    Console.WriteLine($"{e.OldPrice} -> {e.NewPrice}");
mug.PriceChanged += handler;
mug.Price = 9.99m;
mug.PriceChanged -= handler;   // unsubscribe when done
` }],
      qa: [['Why can an event subscription cause a memory leak?', 'The publisher holds a delegate referencing the subscriber. If the publisher lives longer, the subscriber cannot be collected until it unsubscribes.']],
      related: ['observer', 'delegates-lambdas']
    },
    {
      id: 'linq',
      title: 'LINQ',
      level: 2,
      tags: ['linq', 'query', 'collections'],
      summary: 'Language Integrated Query gives one set of operators (`Where`, `Select`, `GroupBy`, `OrderBy`, `Join`...) for in-memory collections, databases (via EF Core) and more.',
      points: [
        'Method syntax (`.Where(x => ...)`) is the most common; query syntax (`from x in ... select`) reads well for joins and grouping.',
        'Projection with `Select` shapes results; `SelectMany` flattens nested sequences.',
        '.NET 6 added `Chunk`, `MinBy`, `MaxBy`, `DistinctBy`; .NET 9 added `CountBy`, `AggregateBy` and `Index`; .NET 10 added `LeftJoin` and `RightJoin`.',
        '`First` throws on empty, `FirstOrDefault` returns default; `Single` also throws on more than one match.',
        'Prefer `Any()` over `Count() > 0`: it stops at the first element.'
      ],
      code: [{ src: c`
record Order(int Id, string Customer, string Country, decimal Total, DateOnly Date);

var bigSpenders = orders
    .Where(o => o.Date.Year == 2026)
    .GroupBy(o => o.Customer)
    .Select(g => new { Customer = g.Key, Spent = g.Sum(o => o.Total), Orders = g.Count() })
    .Where(x => x.Spent > 1_000)
    .OrderByDescending(x => x.Spent)
    .Take(10)
    .ToList();

var ordersPerCountry = orders.CountBy(o => o.Country);          // .NET 9
var largest = orders.MaxBy(o => o.Total);                       // .NET 6
foreach (var batch in orders.Chunk(100)) Save(batch);           // batches of 100
foreach (var (index, order) in orders.Index()) Console.WriteLine($"{index}: {order.Id}");

// Query syntax join
var withNames =
    from o in orders
    join c in customers on o.Customer equals c.Id
    select new { o.Id, c.Name, o.Total };
` }],
      tip: 'Read a LINQ chain top to bottom as a pipeline: filter early (`Where`) and project late (`Select`) to keep each step cheap.',
      qa: [
        ['What is the difference between First and Single?', 'First returns the first match and ignores the rest. Single requires exactly one match and throws if there are none or several.'],
        ['Why prefer Any() over Count() > 0?', 'Any stops at the first element, while Count may enumerate the whole sequence.']
      ],
      related: ['deferred-execution', 'ienumerable-iqueryable', 'iterators-yield']
    },
    {
      id: 'deferred-execution',
      title: 'Deferred execution',
      level: 2,
      tags: ['linq', 'lazy', 'performance'],
      summary: 'Most LINQ operators build a query without running it. The work happens when you enumerate: `foreach`, `ToList()`, `Count()`, `First()` and similar.',
      points: [
        'Streaming operators (`Where`, `Select`, `Take`) process one element at a time.',
        'Buffering operators (`OrderBy`, `GroupBy`, `Reverse`) must read the whole source before yielding anything.',
        'Enumerating a query twice runs it twice, including any side effects or database calls.',
        'Materialise with `ToList()` or `ToArray()` when you will reuse results, or when the source may change.'
      ],
      code: [{ src: c`
var numbers = new List<int> { 1, 2, 3 };
var query = numbers.Where(n =>
{
    Console.WriteLine($"checking {n}");
    return n > 1;
});

numbers.Add(4);                       // query not run yet
Console.WriteLine("before");
foreach (var n in query) Console.WriteLine(n);   // checks 1..4 now

var count = query.Count();            // runs the whole query again!
var cached = query.ToList();          // run once, reuse the list
` }, { name: 'Output', lang: 'text', src: c`
before
checking 1
checking 2
2
checking 3
3
checking 4
4
` }],
      warn: 'Returning an `IEnumerable<T>` built on a `DbContext` or open file from a method is a trap: by the time the caller enumerates, the context may be disposed.',
      qa: [['When does a LINQ query built with Where and Select actually run?', 'When it is enumerated: by foreach, ToList, ToArray, Count, First, Any and other operators that need results.']],
      related: ['linq', 'iterators-yield', 'ienumerable-iqueryable']
    },
    {
      id: 'ienumerable-iqueryable',
      title: 'IEnumerable vs IQueryable',
      level: 2,
      tags: ['linq', 'ef core', 'expression trees'],
      summary: '`IEnumerable<T>` runs LINQ in memory with compiled delegates. `IQueryable<T>` captures the query as an expression tree so a provider such as EF Core can translate it to SQL.',
      points: [
        'On `IQueryable`, `Where(o => o.Total > 100)` becomes a SQL `WHERE` clause and runs in the database.',
        'Calling `AsEnumerable()` or `ToList()` switches to in-memory LINQ: everything after it runs on the client.',
        'Filtering after materialising pulls the whole table into memory. Keep filters on the `IQueryable` side.',
        'Not every C# method can be translated. EF Core throws when it cannot translate part of a query rather than silently evaluating on the client.'
      ],
      code: [{ src: c`
// Good: filter, sort and page in SQL
var page = await db.Orders
    .Where(o => o.Status == OrderStatus.Paid && o.Total > 100)
    .OrderByDescending(o => o.CreatedAt)
    .Select(o => new OrderSummary(o.Id, o.Total))
    .Skip(20).Take(20)
    .ToListAsync(ct);

// Bad: loads every order, then filters in memory
var slow = db.Orders.ToList().Where(o => o.Total > 100);

// Expression vs delegate
Expression<Func<Order, bool>> expr = o => o.Total > 100;  // data: can be translated
Func<Order, bool> func = o => o.Total > 100;              // code: runs in memory
` }],
      qa: [['What is the practical difference between IQueryable and IEnumerable?', 'IQueryable builds an expression tree that a provider translates (for example to SQL) and runs remotely. IEnumerable runs the operators in memory.']],
      related: ['expression-trees', 'efcore-performance', 'linq']
    },
    {
      id: 'iterators-yield',
      title: 'Iterators and yield',
      level: 2,
      tags: ['yield', 'ienumerable', 'lazy'],
      summary: '`yield return` turns a method into a lazy sequence. The compiler generates a state machine that pauses after each item and resumes on the next `MoveNext()`.',
      points: [
        'Nothing in the method runs until the caller starts enumerating, including argument checks.',
        '`yield break` ends the sequence early.',
        'Iterators can produce infinite sequences safely, as long as the consumer stops (`Take`).',
        'To validate arguments eagerly, split into a public method that checks and a private iterator that yields.',
        '`IAsyncEnumerable<T>` with `await foreach` is the async version.'
      ],
      code: [{ src: c`
public static IEnumerable<int> Primes()
{
    for (int n = 2; ; n++)
        if (IsPrime(n)) yield return n;      // infinite, but lazy
}

static bool IsPrime(int n)
{
    for (int d = 2; d * d <= n; d++) if (n % d == 0) return false;
    return true;
}

foreach (var p in Primes().Take(5)) Console.Write($"{p} ");   // 2 3 5 7 11

// Eager validation + lazy iteration
public static IEnumerable<string> ReadLines(string path)
{
    ArgumentException.ThrowIfNullOrEmpty(path);   // runs immediately
    return Iterate(path);

    static IEnumerable<string> Iterate(string p)
    {
        using var reader = File.OpenText(p);
        while (reader.ReadLine() is { } line) yield return line;
    }
}
` }],
      qa: [['Why might an argument check in an iterator method not throw when you call it?', 'Iterator bodies run lazily. The check only executes when enumeration starts, unless you move it to a non-iterator wrapper method.']],
      related: ['deferred-execution', 'async-streams', 'iterator']
    },
    {
      id: 'extension-methods',
      title: 'Extension methods and members',
      level: 2,
      tags: ['extensions', 'c# 14'],
      summary: 'Extension methods add methods to existing types without changing them: a static method whose first parameter has `this`. C# 14 extension blocks also add extension properties and static members.',
      points: [
        'They must live in a non-nested, non-generic static class and are found through `using` directives.',
        'LINQ is built entirely from extension methods on `IEnumerable<T>`.',
        'Instance methods always win over extensions with the same signature.',
        'C# 14 `extension(Type receiver) { ... }` blocks group extension methods and properties for one receiver type.',
        'Use them for fluent helpers and adapters, not to hide important behaviour in surprising places.'
      ],
      code: [{ src: c`
public static class StringExtensions
{
    public static string Truncate(this string value, int max) =>
        value.Length <= max ? value : value[..max] + "...";

    public static bool IsBlank(this string? value) => string.IsNullOrWhiteSpace(value);
}

// C# 14 extension block: properties and static members too
public static class EnumerableExtensions
{
    extension<T>(IEnumerable<T> source)
    {
        public bool IsEmpty => !source.Any();
        public IEnumerable<T> WhereNotNull() => source.Where(x => x is not null);
    }
}

"Hello extension methods".Truncate(5);   // "Hello..."
int[] none = [];
bool empty = none.IsEmpty;                 // extension property
` }],
      qa: [['If a type has an instance method and an extension method with the same signature, which is called?', 'The instance method. Extension methods are only considered when no applicable instance method exists.']],
      related: ['linq', 'decorator']
    },
    {
      id: 'pattern-matching',
      title: 'Pattern matching in depth',
      level: 2,
      tags: ['patterns', 'switch', 'list patterns'],
      summary: 'Patterns test the shape of data: type, properties, positions, ranges and list contents. They work in `is`, `switch` statements and switch expressions.',
      points: [
        '**Property patterns**: `{ Status: OrderStatus.Paid, Total: > 100 }`; nested as `{ Address.Country: "VN" }`.',
        '**Positional patterns** use `Deconstruct`: `(0, 0)` for a point at the origin.',
        '**List patterns** (C# 11): `[1, 2, ..]`, `[var first, .., var last]`, `[]` for empty.',
        '**Logical patterns**: `and`, `or`, `not`, with parentheses for grouping. `is not null` is the idiomatic null check.',
        'Patterns can declare variables (`is CardPayment { Last4: var last4 }`) that are definitely assigned when the match succeeds.'
      ],
      code: [{ src: c`
string Describe(object? value) => value switch
{
    null                                => "nothing",
    int n when n < 0                    => "negative int",
    int and (0 or 1)                    => "bit",
    string { Length: 0 }                => "empty string",
    string s                            => $"text of {s.Length}",
    Point(0, 0)                         => "origin",
    Point(var x, _) when x > 0          => "right half",
    int[] and []                        => "empty array",
    int[] and [var only]                => $"one item: {only}",
    int[] and [var first, .., var last] => $"{first}..{last}",
    _                                   => "something else"
};

if (order is { Status: OrderStatus.Paid, Customer.Tier: "Gold" })
    ApplyGoldPerks(order);

if (input is not (null or ""))
    Process(input);

public record Point(int X, int Y);
` }],
      qa: [['What does the list pattern [var first, .., var last] match?', 'Any list or array with at least two elements, binding the first and last elements; `..` matches any number of elements in between.']],
      related: ['switch-expressions', 'records-immutability']
    },
    {
      id: 'records-immutability',
      title: 'Records and immutability',
      level: 2,
      tags: ['record', 'immutable', 'with'],
      summary: 'Records give you value equality, a readable `ToString`, deconstruction and non-destructive mutation with `with`. Immutable data is easier to reason about, cache and share across threads.',
      points: [
        'Positional records (`record Money(decimal Amount, string Currency)`) generate init-only properties and a constructor.',
        '`with` copies the record and changes selected properties. The copy is shallow: nested lists are shared.',
        'Equality compares every property, including collections by reference. Two records holding different `List` instances are not equal even with the same items.',
        'For collections that never change, use `ImmutableArray<T>`, `ImmutableList<T>` or `FrozenSet<T>`.',
        'Add validation in an explicit property or constructor body; positional parameters alone cannot validate.'
      ],
      code: [{ src: c`
public record Money(decimal Amount, string Currency)
{
    public decimal Amount { get; init; } = Amount >= 0 ? Amount
        : throw new ArgumentOutOfRangeException(nameof(Amount));

    public Money Add(Money other) =>
        other.Currency == Currency
            ? this with { Amount = Amount + other.Amount }
            : throw new InvalidOperationException("Currency mismatch");
}

var price = new Money(10m, "USD");
var total = price.Add(new Money(5m, "USD"));
Console.WriteLine(total);                       // Money { Amount = 15, Currency = USD }
Console.WriteLine(price == new Money(10m, "USD")); // True

var tags = ImmutableArray.Create("new", "sale");
var more = tags.Add("clearance");               // tags is unchanged
` }],
      qa: [['Is a with expression a deep copy?', 'No. It copies property values, so reference-type properties such as lists still point at the same objects.']],
      related: ['structs-records', 'ddd-entities-value-objects', 'prototype']
    },
    {
      id: 'equality',
      title: 'Equality and hashing',
      level: 2,
      tags: ['equals', 'gethashcode', 'iequatable'],
      summary: 'Classes compare by reference by default, structs field by field. Override equality when two objects with the same data should be treated as the same, and always keep `Equals` and `GetHashCode` consistent.',
      points: [
        'Contract: if `a.Equals(b)` then `a.GetHashCode() == b.GetHashCode()`. Breaking it makes dictionary and set lookups fail.',
        'Implement `IEquatable<T>` to avoid boxing and casts; override `Equals(object)`, `GetHashCode`, `==` and `!=` together.',
        'Use `HashCode.Combine(a, b, c)` to build hash codes.',
        'Never base a hash code on mutable fields of an object stored in a hash set.',
        'Records generate all of this for you.'
      ],
      code: [{ src: c`
public sealed class Sku : IEquatable<Sku>
{
    public Sku(string code) => Code = code.ToUpperInvariant();
    public string Code { get; }

    public bool Equals(Sku? other) => other is not null && Code == other.Code;
    public override bool Equals(object? obj) => Equals(obj as Sku);
    public override int GetHashCode() => Code.GetHashCode();

    public static bool operator ==(Sku? a, Sku? b) => Equals(a, b);
    public static bool operator !=(Sku? a, Sku? b) => !Equals(a, b);
}

var set = new HashSet<Sku> { new("abc-1") };
Console.WriteLine(set.Contains(new Sku("ABC-1")));   // True

// Custom comparer when you cannot change the type
var byEmail = new Dictionary<string, User>(StringComparer.OrdinalIgnoreCase);
` }],
      qa: [['What breaks if Equals is overridden but GetHashCode is not?', 'Hash-based collections: equal objects may land in different buckets, so Dictionary and HashSet lookups fail to find them.']],
      related: ['records-immutability', 'collections', 'operator-overloading']
    },
    {
      id: 'operator-overloading',
      title: 'Operators and conversions',
      level: 2,
      tags: ['operators', 'implicit', 'explicit'],
      summary: 'Types can define arithmetic, comparison and conversion operators so they read naturally, such as `price * 2` for a `Money` type.',
      points: [
        'Operators are `public static` methods; some must be overloaded in pairs (`==` with `!=`, `<` with `>`).',
        '`implicit` conversions should never lose data or throw; use `explicit` when they might.',
        'C# 14 allows user-defined compound assignment operators (`+=`) that update in place.',
        'Only overload operators when the meaning is obvious. A surprising `+` is worse than a named method.'
      ],
      code: [{ src: c`
public readonly record struct Money(decimal Amount, string Currency) : IComparable<Money>
{
    public static Money operator +(Money a, Money b)
    {
        if (a.Currency != b.Currency) throw new InvalidOperationException("Currency mismatch");
        return a with { Amount = a.Amount + b.Amount };
    }

    public static Money operator *(Money m, decimal factor) => m with { Amount = m.Amount * factor };

    public static bool operator <(Money a, Money b) => a.CompareTo(b) < 0;
    public static bool operator >(Money a, Money b) => a.CompareTo(b) > 0;

    public int CompareTo(Money other) => Amount.CompareTo(other.Amount);

    public static explicit operator decimal(Money m) => m.Amount;     // loses currency
}

var total = new Money(10, "EUR") + new Money(5, "EUR") * 2;          // 20 EUR
decimal raw = (decimal)total;
` }],
      qa: [['When should a conversion operator be explicit rather than implicit?', 'When the conversion can lose information or throw, so the caller must state it on purpose with a cast.']],
      related: ['equality', 'generic-math']
    },
    {
      id: 'attributes-reflection',
      title: 'Attributes and reflection',
      level: 2,
      tags: ['attributes', 'reflection', 'metadata'],
      summary: 'Attributes attach metadata to code (`[Required]`, `[HttpGet]`, `[Obsolete]`). Reflection reads metadata and members at run time, which is how serializers, test runners and DI containers discover your types.',
      points: [
        'Create an attribute by deriving from `Attribute`; restrict targets with `[AttributeUsage]`.',
        'Read attributes with `type.GetCustomAttribute<T>()` or `GetCustomAttributes`.',
        'Reflection is slow compared with direct calls and breaks with trimming and Native AOT unless annotated.',
        'Cache `PropertyInfo` and `MethodInfo` lookups; or replace reflection with source generators that produce code at compile time.',
        'Generic attributes (`[Validator<EmailRule>]`) are allowed since C# 11.'
      ],
      code: [{ src: c`
[AttributeUsage(AttributeTargets.Property)]
public sealed class MaskAttribute(char symbol = '*') : Attribute
{
    public char Symbol { get; } = symbol;
}

public record Customer(string Name, [property: Mask] string CardNumber);

public static string Describe(object obj)
{
    var parts = obj.GetType()
        .GetProperties(BindingFlags.Public | BindingFlags.Instance)
        .Select(p =>
        {
            var value = p.GetValue(obj)?.ToString() ?? "";
            var mask = p.GetCustomAttribute<MaskAttribute>();
            return $"{p.Name}={(mask is null ? value : new string(mask.Symbol, value.Length))}";
        });
    return string.Join(", ", parts);
}

Console.WriteLine(Describe(new Customer("Ana", "4111111111111111")));
// Name=Ana, CardNumber=****************
` }],
      qa: [['Why is reflection a problem for Native AOT?', 'AOT trims code that is not statically referenced and cannot generate code at run time, so members accessed only via reflection may be removed.']],
      related: ['source-generators', 'native-aot-trimming', 'expression-trees']
    },
    {
      id: 'modern-syntax',
      title: 'Modern syntax shortcuts',
      level: 2,
      tags: ['c# 12', 'c# 13', 'c# 14', 'collection expressions'],
      summary: 'Recent C# versions removed a lot of ceremony. Knowing these shortcuts helps you read current codebases and write less boilerplate.',
      points: [
        '**Collection expressions** (C# 12): `int[] a = [1, 2, 3];`, spread with `[..first, ..second]`, works for lists, spans and immutable types.',
        '**Primary constructors** on classes and structs (C# 12).',
        '**Target-typed new**: `List<int> xs = new();`',
        '**Alias any type** (C# 12): `using Point = (int X, int Y);`',
        '**params collections** (C# 13) and **null-conditional assignment** `a?.B = c` (C# 14).',
        '**file-local types** (`file class Helper`) are visible only in their source file.'
      ],
      code: [{ src: c`
using Point = (int X, int Y);                  // alias any type

int[] first = [1, 2];
List<int> all = [..first, 3, ..GetMore()];      // spread
ReadOnlySpan<char> vowels = ['a', 'e', 'i', 'o', 'u'];
Dictionary<string, int> stock = new();          // target-typed new

public class OrderService(IOrderRepository repo, ILogger<OrderService> log)  // primary ctor
{
    public async Task CancelAsync(Guid id)
    {
        var order = await repo.FindAsync(id);
        order?.Status = OrderStatus.Cancelled;   // C# 14 null-conditional assignment
        log.LogInformation("Cancelled {Id}", id);
    }
}

Point origin = (0, 0);

file sealed class InternalHelper { }            // only this file can see it
` }],
      qa: [['What does [..a, ..b] do in a collection expression?', 'It spreads the elements of a and b into the new collection, concatenating them.']],
      related: ['csharp-versions', 'classes-objects']
    }
  ]
});
