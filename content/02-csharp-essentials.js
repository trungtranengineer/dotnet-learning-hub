DN.track({
  id: 'csharp-essentials',
  title: 'C# Essentials',
  ns: 'CSharp',
  stage: 'Foundations',
  blurb: 'The everyday language: types, control flow, classes, interfaces, strings, collections and null safety. Master these and the rest of the guide reads easily.',
  topics: [
    {
      id: 'program-structure',
      title: 'Program structure',
      level: 1,
      tags: ['top-level statements', 'namespaces', 'usings'],
      summary: 'Modern C# programs start with **top-level statements**: code at the top of `Program.cs` becomes the entry point, with no `Main` method or class to write.',
      points: [
        'Only one file per project can have top-level statements. `args` is available implicitly.',
        '**File-scoped namespaces** (`namespace Shop;`) remove one level of indentation.',
        '**Global usings** (`global using System.Text.Json;`) apply to every file in the project.',
        '`<ImplicitUsings>enable</ImplicitUsings>` adds common namespaces such as `System`, `System.Linq` and `System.Threading.Tasks` automatically.'
      ],
      code: [
        { name: 'Program.cs', src: c`
// The whole program: no class, no Main
var name = args.Length > 0 ? args[0] : "world";
Console.WriteLine($"Hello, {name}!");

return 0;   // exit code (optional)
` },
        { name: 'Order.cs', src: c`
namespace Shop.Orders;          // file-scoped namespace

public class Order
{
    public Guid Id { get; } = Guid.NewGuid();
}
` },
        { name: 'GlobalUsings.cs', src: c`
global using System.Text.Json;
global using Shop.Orders;
` }
      ],
      qa: [['What does ImplicitUsings do?', 'It generates global using directives for the namespaces most projects of that SDK type need, such as System, System.Collections.Generic and System.Linq.']],
      related: ['file-based-apps', 'assemblies-namespaces']
    },
    {
      id: 'types-variables',
      title: 'Types and variables',
      level: 1,
      tags: ['int', 'decimal', 'var', 'const'],
      summary: 'C# is statically typed: every variable has a type known at compile time. `var` lets the compiler infer it, but the type is still fixed.',
      points: [
        'Integers: `int` (32-bit), `long` (64-bit), `short`, `byte`; floating point: `double`, `float`; exact decimals: `decimal`.',
        'Use `decimal` for money. `double` cannot represent 0.1 exactly.',
        '`const` is a compile-time constant; `readonly` fields are set once, at declaration or in the constructor.',
        'Implicit conversions are allowed when no data can be lost (int to long). Narrowing needs an explicit cast.',
        'Integer overflow wraps silently by default. Use `checked` when overflow must fail loudly.'
      ],
      code: [{ src: c`
int quantity = 3;
var price = 19.99m;              // m suffix = decimal
long views = 3_000_000_000L;      // digit separators
double ratio = 0.1 + 0.2;         // 0.30000000000000004
const int MaxItems = 100;

decimal total = quantity * price; // int widens to decimal
int truncated = (int)9.99;        // 9, explicit cast

int big = int.MaxValue;
int wrapped = big + 1;            // -2147483648, silent overflow
int safe = checked(big + 1);      // throws OverflowException

bool ok = int.TryParse("42", out int parsed);
` }],
      warn: 'Never compare floating-point numbers with `==` after arithmetic. Compare with a tolerance, or use `decimal` when exact decimal values matter.',
      qa: [
        ['Which numeric type should you use for currency?', '`decimal`: it stores base-10 digits exactly, so 0.1 + 0.2 equals 0.3.'],
        ['What is the difference between const and readonly?', '`const` values are baked in at compile time and must be literals. `readonly` fields are assigned at run time, once, in a declaration or constructor.']
      ],
      related: ['value-vs-reference', 'operators-expressions']
    },
    {
      id: 'operators-expressions',
      title: 'Operators you use daily',
      level: 1,
      tags: ['null-coalescing', 'ranges', 'ternary'],
      summary: 'Beyond arithmetic, C# has operators that remove boilerplate around nulls, conditions and slicing.',
      points: [
        '`a ?? b` returns `b` when `a` is null; `x ??= value` assigns only if `x` is null.',
        '`obj?.Prop` returns null instead of throwing when `obj` is null. C# 14 also allows `obj?.Prop = value`.',
        '`cond ? a : b` is the conditional (ternary) operator.',
        'Indices and ranges: `arr[^1]` is the last element, `arr[1..3]` is a slice from 1 up to (not including) 3.',
        '`is` tests type or pattern; `as` casts or returns null; `nameof(x)` gives a refactor-safe name.'
      ],
      code: [{ src: c`
string? nickname = null;
string display = nickname ?? "Guest";

List<string>? tags = null;
tags ??= new List<string>();

int? length = customer?.Address?.Street?.Length;

int[] scores = [90, 72, 85, 64, 99];
int last = scores[^1];           // 99
int[] middle = scores[1..4];     // [72, 85, 64]
string firstThree = "Dotnet"[..3]; // "Dot"

object o = "hello";
if (o is string s && s.Length > 3) Console.WriteLine(s.ToUpper());

throw new ArgumentNullException(nameof(customer));
` }],
      qa: [['What does scores[^1] return?', 'The last element. `^n` counts from the end, so `^1` is the final item.']],
      related: ['nullable', 'types-variables']
    },
    {
      id: 'control-flow',
      title: 'Control flow',
      level: 1,
      tags: ['if', 'loops', 'foreach'],
      summary: 'Branching with `if` and `switch`, and looping with `for`, `foreach`, `while` and `do`. Prefer `foreach` for sequences and early returns for readability.',
      points: [
        '`foreach` works on anything with a `GetEnumerator()` method, not only collections.',
        '`break` exits the loop, `continue` skips to the next iteration.',
        'Guard clauses (return early on invalid input) keep the main path unindented.',
        'You cannot modify a `List<T>` while iterating it with `foreach`; collect changes first or iterate backwards with `for`.'
      ],
      code: [{ src: c`
foreach (var order in orders)
{
    if (order.IsCancelled) continue;
    if (order.Total > 10_000) { Flag(order); break; }
    Process(order);
}

for (int i = items.Count - 1; i >= 0; i--)
{
    if (items[i].Expired) items.RemoveAt(i);   // safe: iterating backwards
}

int attempts = 0;
while (!TryConnect() && attempts++ < 3)
{
    await Task.Delay(500);
}

// Guard clause instead of nesting
string Describe(Order? order)
{
    if (order is null) return "No order";
    if (order.Lines.Count == 0) return "Empty order";
    return $"{order.Lines.Count} lines, total {order.Total:C}";
}
` }],
      qa: [['Why does modifying a List inside foreach throw?', 'The enumerator checks a version number; adding or removing items changes it, and the next MoveNext throws InvalidOperationException.']],
      related: ['switch-expressions', 'iterators-yield']
    },
    {
      id: 'switch-expressions',
      title: 'Switch expressions and patterns',
      level: 1,
      tags: ['pattern matching', 'switch'],
      summary: 'A **switch expression** maps an input to a value in one expression. Combined with patterns it replaces long if/else chains.',
      points: [
        'Each arm is `pattern => result`; `_` is the discard (default) arm.',
        'Type patterns (`CardPayment card`), relational patterns (`< 0`), and logical `and`, `or`, `not` combine freely.',
        'Property patterns (`{ Status: "Paid" }`) look inside objects.',
        'The compiler warns when the arms do not cover every input.'
      ],
      code: [{ src: c`
decimal Shipping(Order order) => order switch
{
    { Total: >= 100 }                 => 0m,
    { Country: "VN" or "TH" }         => 2.5m,
    { Weight: > 20 }                  => 25m,
    _                                 => 9.99m
};

string StockLabel(int onHand) => onHand switch
{
    <= 0           => "Out of stock",
    > 0 and < 5    => "Only a few left",
    >= 5 and < 50  => "In stock",
    _              => "Plenty in stock"
};

decimal ProcessingFee(Payment payment) => payment switch
{
    CardPayment { Network: "Amex" } c => c.Amount * 0.035m,
    CardPayment c                     => c.Amount * 0.029m + 0.30m,
    BankTransfer                      => 0.50m,
    null                              => throw new ArgumentNullException(nameof(payment)),
    _                                 => throw new NotSupportedException(payment.GetType().Name)
};
` }],
      qa: [['What does the _ arm mean in a switch expression?', 'It is the discard pattern: it matches anything not matched by earlier arms, like default.']],
      related: ['pattern-matching', 'control-flow']
    },
    {
      id: 'methods-parameters',
      title: 'Methods and parameters',
      level: 1,
      tags: ['ref', 'out', 'params', 'optional'],
      summary: 'Methods take parameters by value by default. Modifiers change that: `ref` and `out` pass by reference, `in` passes a read-only reference, and `params` accepts a variable number of arguments.',
      points: [
        '`out` must be assigned by the method (the `TryParse` pattern); `ref` must be initialised by the caller.',
        '`params` works with arrays and, since C# 13, any collection type such as `params ReadOnlySpan<T>`.',
        'Optional parameters have defaults; named arguments make calls readable (`Send(to: x, retry: true)`).',
        'Expression-bodied members (`=> expr`) suit one-line methods.',
        'Overloads share a name but differ in parameter types or count.'
      ],
      code: [{ src: c`
static bool TryDivide(int a, int b, out int result)
{
    if (b == 0) { result = 0; return false; }
    result = a / b;
    return true;
}

static void Swap<T>(ref T x, ref T y) => (x, y) = (y, x);

static int Sum(params ReadOnlySpan<int> values)   // C# 13: no array allocation
{
    int total = 0;
    foreach (var v in values) total += v;
    return total;
}

static string Greet(string name, string greeting = "Hello", bool shout = false)
{
    var text = $"{greeting}, {name}";
    return shout ? text.ToUpperInvariant() : text;
}

if (TryDivide(10, 3, out var q)) Console.WriteLine(q);
int a = 1, b = 2;
Swap(ref a, ref b);
Console.WriteLine(Sum(1, 2, 3, 4));
Console.WriteLine(Greet("Ana", shout: true));
` }],
      qa: [['What is the difference between ref and out?', 'With `ref` the caller must initialise the variable and the method may read it. With `out` the method must assign it before returning.']],
      related: ['delegates-lambdas', 'span-memory']
    },
    {
      id: 'classes-objects',
      title: 'Classes and objects',
      level: 1,
      tags: ['class', 'constructor', 'static'],
      summary: 'A class bundles state (fields, properties) and behaviour (methods). Constructors establish a valid initial state; keep the object valid after every public method.',
      points: [
        'Fields hold data and are usually `private`. Properties expose data with optional logic.',
        'Constructors can chain with `: this(...)` and call base constructors with `: base(...)`.',
        '**Primary constructors** (C# 12) put parameters on the class declaration.',
        '`static` members belong to the type, not an instance. Static classes hold only static members.',
        'Object initializers (`new Order { Id = 1 }`) set accessible properties after construction.'
      ],
      code: [{ src: c`
public class BankAccount
{
    private readonly List<decimal> _transactions = [];

    public BankAccount(string owner, decimal opening = 0)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(owner);
        Owner = owner;
        if (opening > 0) Deposit(opening);
    }

    public string Owner { get; }
    public decimal Balance => _transactions.Sum();
    public static int MinimumAge { get; } = 18;

    public void Deposit(decimal amount)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(amount);
        _transactions.Add(amount);
    }

    public bool TryWithdraw(decimal amount)
    {
        if (amount <= 0 || amount > Balance) return false;
        _transactions.Add(-amount);
        return true;
    }
}

// Primary constructor (C# 12): parameters captured for the whole class
public class Greeter(string name)
{
    public string Greet() => $"Hello, {name}";
}
` }],
      qa: [['What does a primary constructor parameter become?', 'A parameter in scope for the whole class body. The compiler captures it in a hidden field only if members use it; it is not a public property.']],
      related: ['properties', 'structs-records', 'inheritance']
    },
    {
      id: 'properties',
      title: 'Properties in depth',
      level: 2,
      tags: ['init', 'required', 'field keyword'],
      summary: 'Properties look like fields to callers but run code. Auto-properties, `init` setters, `required` members and the C# 14 `field` keyword cover most needs without manual backing fields.',
      points: [
        '`{ get; set; }` auto-property; `{ get; }` read-only (set in constructor); `{ get; init; }` settable only during initialization.',
        '`required` forces callers to set the member in an object initializer.',
        'Computed properties (`public decimal Total => ...`) have no storage.',
        'C# 14 `field` keyword gives access to the compiler-generated backing field, so validation no longer needs a hand-written field.'
      ],
      code: [{ src: c`
public class Product
{
    public required string Sku { get; init; }        // must be set, then immutable
    public string Name { get; set; } = "";
    public decimal Price
    {
        get;
        set => field = value >= 0 ? value : throw new ArgumentOutOfRangeException(nameof(value));
    }                                               // C# 14 'field' keyword
    public int Stock { get; private set; }
    public bool InStock => Stock > 0;               // computed

    public void Restock(int qty) => Stock += qty;
}

var p = new Product { Sku = "A-100", Name = "Mug", Price = 9.5m };
// p.Sku = "B";     // error: init-only
// new Product { }  // error: required member Sku not set
` }],
      qa: [['What does the required modifier enforce?', 'That every object initializer sets the member, checked at compile time (unless a constructor is marked SetsRequiredMembers).']],
      related: ['classes-objects', 'records-immutability']
    },
    {
      id: 'structs-records',
      title: 'Class, struct or record',
      level: 1,
      tags: ['struct', 'record', 'class'],
      summary: 'Choose a **class** for entities with identity and behaviour, a **struct** for small immutable values, and a **record** when the type is mostly data and should compare by value.',
      table: {
        title: 'Comparison',
        head: ['', 'class', 'struct', 'record (class)', 'record struct'],
        rows: [
          ['Kind', 'Reference', 'Value', 'Reference', 'Value'],
          ['Equality', 'Reference', 'Field by field (slow reflection default)', 'Value, generated', 'Value, generated'],
          ['Copy on assign', 'No', 'Yes', 'No', 'Yes'],
          ['Inheritance', 'Yes', 'No', 'Records only', 'No'],
          ['Good for', 'Services, entities', 'Small values, < 16 bytes', 'DTOs, events, messages', 'Small value objects']
        ]
      },
      code: [{ src: c`
public class Customer               // identity matters
{
    public Guid Id { get; } = Guid.NewGuid();
    public string Name { get; set; } = "";
}

public readonly struct Money(decimal amount, string currency)
{
    public decimal Amount { get; } = amount;
    public string Currency { get; } = currency;
}

public record OrderPlaced(Guid OrderId, decimal Total, DateTimeOffset At);
public readonly record struct Coordinates(double Lat, double Lng);

var e1 = new OrderPlaced(id, 10m, now);
var e2 = new OrderPlaced(id, 10m, now);
Console.WriteLine(e1 == e2);        // True: value equality
Console.WriteLine(e1);              // OrderPlaced { OrderId = ..., Total = 10, ... }
var e3 = e1 with { Total = 12m };   // non-destructive copy
` }],
      tip: 'Mark structs `readonly` when possible. It prevents accidental mutation and lets the compiler skip defensive copies.',
      qa: [['When is a struct a poor choice?', 'When it is large (copies get expensive), mutable (copies cause confusing bugs), or frequently boxed through interfaces or object.']],
      related: ['value-vs-reference', 'records-immutability', 'ddd-entities-value-objects']
    },
    {
      id: 'inheritance',
      title: 'Inheritance and polymorphism',
      level: 1,
      tags: ['virtual', 'abstract', 'override', 'sealed'],
      summary: 'A derived class reuses and specialises a base class. Polymorphism lets code call a `virtual` member on a base reference and get the derived behaviour.',
      points: [
        '`abstract` classes cannot be instantiated and can declare abstract members that subclasses must implement.',
        '`virtual` allows overriding; `override` provides the new implementation; `sealed` stops further overriding or inheritance.',
        '`new` on a member **hides** the base member instead of overriding it. Calls through a base reference still use the base version, which surprises people.',
        'C# has single class inheritance but a class can implement many interfaces.',
        'Seal classes by default. Design for inheritance explicitly or prevent it.'
      ],
      code: [{ src: c`
public abstract class Notification(string recipient)
{
    public string Recipient { get; } = recipient;
    public abstract Task SendAsync(string message);
    public virtual string Format(string message) => message.Trim();
}

public sealed class EmailNotification(string email) : Notification(email)
{
    public override Task SendAsync(string message)
    {
        Console.WriteLine($"Email to {Recipient}: {Format(message)}");
        return Task.CompletedTask;
    }

    public override string Format(string message) => $"<p>{base.Format(message)}</p>";
}

public sealed class SmsNotification(string phone) : Notification(phone)
{
    public override Task SendAsync(string message)
    {
        var text = Format(message);
        Console.WriteLine($"SMS to {Recipient}: {text[..Math.Min(160, text.Length)]}");
        return Task.CompletedTask;
    }
}

List<Notification> all = [new EmailNotification("a@b.com"), new SmsNotification("+84...")];
foreach (var n in all) await n.SendAsync(" Your order shipped ");   // polymorphic call
` }],
      qa: [['What is the difference between override and new on a method?', '`override` replaces a virtual method, so base-typed references call the new version. `new` hides it, so base-typed references still call the base version.']],
      related: ['interfaces', 'composition-over-inheritance', 'lsp']
    },
    {
      id: 'interfaces',
      title: 'Interfaces',
      level: 1,
      tags: ['interface', 'abstraction', 'contracts'],
      summary: 'An interface is a contract: a set of members a type promises to provide. Interfaces let you swap implementations, mock dependencies in tests and depend on abstractions.',
      points: [
        'Name interfaces with an `I` prefix by convention: `IClock`, `IOrderRepository`.',
        '**Explicit implementation** (`void IDisposable.Dispose()`) hides a member unless accessed through the interface.',
        '**Default interface methods** (C# 8) let you add members with a body without breaking implementers.',
        '**Static abstract members** (C# 11) let interfaces require static methods and operators, which powers generic math.',
        'Keep interfaces small and focused on what the consumer needs.'
      ],
      code: [{ src: c`
public interface IClock
{
    DateTimeOffset Now { get; }
}

public interface IOrderRepository
{
    Task<Order?> FindAsync(Guid id, CancellationToken ct = default);
    Task AddAsync(Order order, CancellationToken ct = default);
}

public sealed class SystemClock : IClock
{
    public DateTimeOffset Now => DateTimeOffset.UtcNow;
}

public interface ILogger2
{
    void Log(string message);
    void LogError(string message) => Log("ERROR: " + message);   // default method
}

public interface IParsable2<TSelf> where TSelf : IParsable2<TSelf>
{
    static abstract TSelf Parse(string s);                       // static abstract
}
` }],
      qa: [['What problem do default interface methods solve?', 'Adding a member to a published interface without breaking every existing implementation, because the interface can supply a default body.']],
      related: ['dip', 'isp', 'generic-math', 'mocking']
    },
    {
      id: 'strings',
      title: 'Strings',
      level: 1,
      tags: ['string', 'interpolation', 'stringbuilder'],
      summary: 'Strings are immutable UTF-16 sequences. Every "change" creates a new string, so build large strings with `StringBuilder`, and always say how you compare them.',
      points: [
        'Interpolation: `$"Total: {total:C2}"`; alignment and format specifiers go after the expression.',
        'Raw string literals (C# 11) use three or more quotes and need no escaping, which suits JSON, SQL and regex.',
        'Use `string.Equals(a, b, StringComparison.OrdinalIgnoreCase)` for identifiers and keys; use culture-aware comparison only for text shown to people.',
        '`string.IsNullOrWhiteSpace`, `Split`, `Join`, `Contains`, `StartsWith`, `Trim`, `Replace` cover most needs.',
        'For heavy concatenation in loops, use `StringBuilder` or `string.Join`.'
      ],
      code: [{ src: c`
var name = "Ana";
var total = 1234.5m;
Console.WriteLine($"{name,-10}|{total,12:N2}|");   // alignment and format

var json = """
    {
      "name": "Ana",
      "tags": ["vip", "beta"]
    }
    """;                                          // raw string literal

var payload = $$"""{"user": "{{name}}"}""";       // raw + interpolation

bool same = string.Equals("FILE.txt", "file.TXT", StringComparison.OrdinalIgnoreCase);

var sb = new StringBuilder();
foreach (var line in lines) sb.AppendLine(line.Trim());
string report = sb.ToString();

string csv = string.Join(",", new[] { "a", "b", "c" });
string[] parts = "a, b ,c".Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
` }],
      warn: 'Avoid `ToLower()` or `ToUpper()` for comparisons. It allocates, and culture rules (the Turkish dotless i) can give wrong answers. Pass a `StringComparison` instead.',
      qa: [['Why use StringComparison.Ordinal for keys and identifiers?', 'Ordinal compares raw char values: it is fast and gives the same answer on every machine, unlike culture-sensitive comparison.']],
      related: ['string-performance', 'regex']
    },
    {
      id: 'collections',
      title: 'Collections',
      level: 1,
      tags: ['list', 'dictionary', 'hashset'],
      summary: 'Pick a collection by how you access the data: by index (`List<T>`), by key (`Dictionary<K,V>`), uniqueness (`HashSet<T>`), order of arrival (`Queue<T>`, `Stack<T>`), or never changing (`FrozenDictionary`, immutable collections).',
      table: {
        title: 'Choosing a collection',
        head: ['Type', 'Lookup', 'Add', 'Use for'],
        rows: [
          ['`T[]`', 'O(1) by index', 'Fixed size', 'Known-size data, spans'],
          ['`List<T>`', 'O(1) index, O(n) search', 'O(1) amortised', 'General ordered lists'],
          ['`Dictionary<K,V>`', 'O(1) by key', 'O(1)', 'Lookups by key'],
          ['`HashSet<T>`', 'O(1) contains', 'O(1)', 'Uniqueness, set operations'],
          ['`SortedDictionary<K,V>`', 'O(log n)', 'O(log n)', 'Keys kept in order'],
          ['`Queue<T>` / `Stack<T>`', 'Peek O(1)', 'O(1)', 'FIFO / LIFO processing'],
          ['`PriorityQueue<T,P>`', 'Min O(1)', 'O(log n)', 'Scheduling, Dijkstra'],
          ['`FrozenDictionary<K,V>`', 'Fastest reads', 'Read-only', 'Build once, read forever']
        ]
      },
      code: [{ src: c`
List<string> names = ["Ana", "Bao", "Chi"];      // collection expression
names.Add("Dung");

var stock = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase)
{
    ["mug"] = 10,
    ["pen"] = 250
};
if (stock.TryGetValue("MUG", out var qty)) Console.WriteLine(qty);

var seen = new HashSet<int>();
bool firstTime = seen.Add(42);                    // false on duplicates

var jobs = new PriorityQueue<string, int>();
jobs.Enqueue("send invoices", 2);
jobs.Enqueue("page on-call", 0);
Console.WriteLine(jobs.Dequeue());                // page on-call

IReadOnlyList<string> exposed = names;            // expose read-only views
` }],
      tip: 'Return `IReadOnlyList<T>` or `IReadOnlyCollection<T>` from public APIs so callers cannot mutate your internal state.',
      qa: [['When would you choose HashSet over List?', 'When you need fast membership checks or uniqueness: Contains is O(1) for HashSet and O(n) for List.']],
      related: ['collection-performance', 'concurrent-collections', 'linq']
    },
    {
      id: 'nullable',
      title: 'Nullable types and null safety',
      level: 1,
      tags: ['null', 'nrt', 'nullable'],
      summary: '`int?` makes a value type nullable. **Nullable reference types** (NRT) make the compiler track which references may be null and warn before you dereference them.',
      points: [
        'With `<Nullable>enable</Nullable>`, `string` means "never null" and `string?` means "may be null".',
        'Flow analysis understands null checks: after `if (x is null) return;`, `x` is treated as non-null.',
        'The null-forgiving operator `x!` silences a warning. Use it rarely; it is a promise the compiler cannot verify.',
        'Attributes such as `[NotNullWhen(true)]` and `[MaybeNull]` describe nullability that types cannot express.',
        'NRT is compile-time only. Public APIs still need run-time guards such as `ArgumentNullException.ThrowIfNull`.'
      ],
      code: [{ src: c`
#nullable enable
public class UserService(IUserRepository repo)
{
    public string DisplayName(int id)
    {
        User? user = repo.Find(id);
        if (user is null) return "Unknown";          // flow analysis: user is non-null below
        return user.Nickname ?? user.FullName;
    }

    public bool TryGetEmail(int id, [NotNullWhen(true)] out string? email)
    {
        email = repo.Find(id)?.Email;
        return email is not null;
    }
}

int? maybeAge = null;
int age = maybeAge ?? 0;
if (maybeAge.HasValue) Console.WriteLine(maybeAge.Value);
` }],
      qa: [['Does enabling nullable reference types change run-time behaviour?', 'No. It only adds compile-time annotations and warnings. Null values can still arrive at run time, for example from deserialisation or callers without NRT.']],
      related: ['operators-expressions', 'null-object']
    },
    {
      id: 'enums',
      title: 'Enums and flags',
      level: 1,
      tags: ['enum', 'flags'],
      summary: 'An enum names a set of integral constants. Mark it `[Flags]` when values can be combined with bitwise OR.',
      points: [
        'The underlying type is `int` unless specified (`enum Small : byte`).',
        'Any integer can be cast to an enum, even undefined values. Validate with `Enum.IsDefined` when input is untrusted.',
        'Flag values must be powers of two: 1, 2, 4, 8. Test with `HasFlag` or bitwise AND.',
        'Parse safely with `Enum.TryParse<T>(text, ignoreCase: true, out var value)`.'
      ],
      code: [{ src: c`
public enum OrderStatus { Pending, Paid, Shipped, Cancelled }

[Flags]
public enum Permissions
{
    None   = 0,
    Read   = 1,
    Write  = 2,
    Delete = 4,
    Admin  = Read | Write | Delete
}

var p = Permissions.Read | Permissions.Write;
bool canWrite = p.HasFlag(Permissions.Write);   // true
Console.WriteLine(p);                            // Read, Write

if (Enum.TryParse<OrderStatus>("shipped", ignoreCase: true, out var status))
    Console.WriteLine(status);                   // Shipped

foreach (var s in Enum.GetValues<OrderStatus>()) Console.WriteLine(s);
` }],
      qa: [['Why must flags enum values be powers of two?', 'Each value must own a separate bit so combinations can be built with OR and tested with AND without overlap.']],
      related: ['switch-expressions', 'state']
    },
    {
      id: 'tuples',
      title: 'Tuples and deconstruction',
      level: 1,
      tags: ['tuple', 'deconstruct'],
      summary: 'Value tuples group a few values without declaring a type: `(int Count, decimal Sum)`. Deconstruction unpacks them, and any type can support it with a `Deconstruct` method.',
      points: [
        'Name tuple elements for readability; names exist only at compile time.',
        'Tuples have value equality: `(1, "a") == (1, "a")` is true.',
        'Use `_` to discard elements you do not need.',
        'For anything public or long-lived, prefer a record so the shape has a name.'
      ],
      code: [{ src: c`
static (int Count, decimal Sum) Stats(IEnumerable<decimal> values)
{
    int count = 0; decimal sum = 0;
    foreach (var v in values) { count++; sum += v; }
    return (count, sum);
}

var (count, sum) = Stats([10m, 20m, 30m]);
var (_, onlySum) = Stats([1m, 2m]);

(a, b) = (b, a);                           // swap without a temp

public record Point(int X, int Y);         // records get Deconstruct for free
var (x, y) = new Point(3, 4);

foreach (var (key, value) in new Dictionary<string, int> { ["a"] = 1 })
    Console.WriteLine($"{key}={value}");
` }],
      qa: [['When should a tuple become a named type?', 'When it crosses a public API, is used in many places, or has more than two or three elements. A record gives the shape a name and documentation.']],
      related: ['structs-records', 'methods-parameters']
    },
    {
      id: 'dates-times',
      title: 'Dates, times and time zones',
      level: 1,
      tags: ['datetime', 'datetimeoffset', 'timezone'],
      summary: 'Store and compare instants as UTC with `DateTimeOffset`. Use `DateOnly` and `TimeOnly` for calendar dates and wall-clock times, and convert to local time only for display.',
      points: [
        '`DateTime` has a `Kind` (Utc, Local, Unspecified) that is easy to lose. `DateTimeOffset` always carries its offset.',
        '`DateOnly` (birthdays, due dates) and `TimeOnly` (opening hours) avoid fake midnight or fake dates.',
        '`TimeZoneInfo.FindSystemTimeZoneById("Asia/Ho_Chi_Minh")` accepts IANA IDs on every OS since .NET 6.',
        'Inject `TimeProvider` instead of calling `DateTime.UtcNow` directly, so tests can control time.',
        'For complex calendar rules, NodaTime gives precise types such as `Instant`, `LocalDate` and `ZonedDateTime`.'
      ],
      code: [{ src: c`
DateTimeOffset placedAt = DateTimeOffset.UtcNow;          // store this
DateOnly birthday = new(1990, 5, 17);
TimeOnly opens = new(9, 0);

var saigon = TimeZoneInfo.FindSystemTimeZoneById("Asia/Ho_Chi_Minh");
DateTimeOffset local = TimeZoneInfo.ConvertTime(placedAt, saigon);
Console.WriteLine(local.ToString("yyyy-MM-dd HH:mm zzz"));

TimeSpan age = DateTimeOffset.UtcNow - placedAt;

public class TrialService(TimeProvider time)
{
    public bool IsExpired(DateTimeOffset started) =>
        time.GetUtcNow() - started > TimeSpan.FromDays(14);
}
` }],
      warn: 'Do not store local times without an offset. When clocks change for daylight saving, an hour of local timestamps repeats and becomes ambiguous.',
      qa: [['Why prefer DateTimeOffset over DateTime for timestamps?', 'It records the offset from UTC, so the value identifies an exact instant regardless of the server time zone.']],
      related: ['timers', 'testing-time']
    },
    {
      id: 'csharp-versions',
      title: 'C# version history',
      level: 1,
      tags: ['language versions', 'features'],
      summary: 'A cheat sheet of the features each recent C# version added, so you can recognise modern syntax and know what your target framework supports.',
      table: {
        title: 'Features by version',
        head: ['Version', '.NET', 'Highlights'],
        rows: [
          ['C# 7.x', 'Framework 4.7 / Core 2', 'Tuples, out var, pattern matching basics, local functions, `ref` returns, `Span<T>` support'],
          ['C# 8', 'Core 3', 'Nullable reference types, async streams, ranges and indices, switch expressions, default interface methods, `using` declarations'],
          ['C# 9', '.NET 5', 'Records, init setters, top-level statements, relational and logical patterns, target-typed `new`'],
          ['C# 10', '.NET 6', 'Global usings, file-scoped namespaces, record structs, extended property patterns'],
          ['C# 11', '.NET 7', 'Raw string literals, required members, list patterns, generic math (static abstract), `file` types, UTF-8 literals'],
          ['C# 12', '.NET 8', 'Primary constructors, collection expressions, default lambda parameters, alias any type, inline arrays'],
          ['C# 13', '.NET 9', '`params` collections, new `Lock` type, `\\e` escape, `ref struct` in async and iterators, partial properties'],
          ['C# 14', '.NET 10', 'Extension members, `field` keyword, null-conditional assignment, implicit span conversions, partial constructors and events'],
          ['C# 15', '.NET 11', 'Union types, `closed` class hierarchies, collection expression arguments (`with(...)`), extension indexers, labeled `break` and `continue`']
        ]
      },
      code: [{ src: c`
// A tour of modern C# in a few lines
public record Order(Guid Id, List<Line> Lines);                  // C# 9 record
public record Line(string Sku, int Qty, decimal Price);

var order = new Order(Guid.NewGuid(), [new("A", 2, 5m), new("B", 1, 9m)]); // C# 12 collection expression

string summary = order.Lines switch                                // C# 11 list patterns
{
    [] => "empty",
    [var only] => $"one line: {only.Sku}",
    [var first, ..] => $"{order.Lines.Count} lines, first {first.Sku}"
};

var sql = """
    SELECT * FROM Orders WHERE Id = @id
    """;                                                             // C# 11 raw string
` }],
      tip: 'The language version defaults to the one that ships with your target framework. Bump the framework rather than forcing `LangVersion`, because some features need runtime support.',
      qa: [['Which C# version introduced records?', 'C# 9 (.NET 5). Record structs followed in C# 10.']],
      related: ['what-is-dotnet', 'modern-syntax']
    }
  ]
});
