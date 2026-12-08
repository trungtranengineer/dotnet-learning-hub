DN.deepDive({
  'span-memory': {
    details: [
      "`Span<T>` is a view over a contiguous block of memory: part of an array, a string, a stack buffer or native memory. It is just a reference plus a length, so creating and slicing spans is free, and code that takes a span works with all of those memory sources without copying. Most performance work in modern .NET (parsers, serializers, Kestrel, System.Text.Json) is built on spans.",
      "### Why Span is a ref struct",
      "A span can point into the stack (`stackalloc`) or into the middle of an object. If it could be stored on the heap, it might outlive that stack frame or block the GC from tracking the object correctly. So `Span<T>` is a `ref struct`: it can only live on the stack. It cannot be a field of a class, cannot be boxed, cannot be captured by a lambda and cannot be used across an `await` or `yield`. The compiler enforces all of this.",
      "### Memory<T> for the heap",
      "`Memory<T>` and `ReadOnlyMemory<T>` are the heap-friendly counterparts: ordinary structs that can be stored in fields and passed across `await`. You keep a `Memory<T>` around and call `.Span` when you need to do synchronous work on the data. Async I/O APIs such as `Stream.ReadAsync(Memory<byte>)` take `Memory<T>` for exactly this reason.",
      "### Typical wins",
      "Parsing with `ReadOnlySpan<char>` instead of `Substring` and `Split` removes the allocations of temporary strings. Formatting into a `stackalloc` buffer with `TryFormat` avoids intermediate strings. Slicing a request buffer into header and body costs nothing. The rule of thumb: accept `ReadOnlySpan<T>` in synchronous APIs that only read data, and `ReadOnlyMemory<T>` in asynchronous ones."
    ],
    examples: [
      c`
public sealed class LineCounter
{
    // private Span<byte> _buffer;
    // error CS8345: Field or auto-implemented property cannot be of type 'Span<byte>'
    //               unless it is an instance member of a ref struct.
    private readonly byte[] _buffer = new byte[64 * 1024];   // store an array (or Memory<T>)

    public async Task<int> CountAsync(Stream input, CancellationToken ct)
    {
        int lines = 0, read;
        while ((read = await input.ReadAsync(_buffer, ct)) > 0)
            lines += CountNewlines(_buffer.AsSpan(0, read));   // span lives between awaits only
        return lines;
    }

    private static int CountNewlines(ReadOnlySpan<byte> chunk) => chunk.Count((byte)'\n');
}
`,
      c`
ReadOnlySpan<char> iban = "NL91ABNA0417164300";
ReadOnlySpan<char> country = iban[..2];        // "NL"   a view: nothing copied
ReadOnlySpan<char> bank = iban.Slice(4, 4);    // "ABNA"
ReadOnlySpan<char> account = iban[8..];        // "0417164300"

byte[] packet = new byte[1500];
Span<byte> header = packet.AsSpan(0, 8);
Span<byte> body = packet.AsSpan(8);
header[0] = 0x02;                              // writes straight into packet
`,
      c`
// "2026-12-08;ORD-1042;3;18.90" parsed without Substring or Split
static OrderLine ParseLine(ReadOnlySpan<char> line)
{
    Span<Range> parts = stackalloc Range[4];
    line.Split(parts, ';');

    return new OrderLine(
        Date: DateOnly.ParseExact(line[parts[0]], "yyyy-MM-dd"),
        OrderId: line[parts[1]].ToString(),                 // the only string we keep
        Quantity: int.Parse(line[parts[2]]),
        Price: decimal.Parse(line[parts[3]], CultureInfo.InvariantCulture));
}

public record OrderLine(DateOnly Date, string OrderId, int Quantity, decimal Price);
`,
      c`
static string FormatOrderNumber(int year, long sequence)
{
    Span<char> buffer = stackalloc char[32];        // on the stack: no heap allocation
    "ORD-".CopyTo(buffer);
    int pos = 4;
    year.TryFormat(buffer[pos..], out int n); pos += n;
    buffer[pos++] = '-';
    sequence.TryFormat(buffer[pos..], out n, "D8"); pos += n;
    return new string(buffer[..pos]);               // the single allocation
}

Console.WriteLine(FormatOrderNumber(2026, 1042));   // ORD-2026-00001042
// Keep stackalloc small (up to ~1 KB) and never inside an unbounded loop.
`,
      c`
public sealed class StreamCopier
{
    private readonly Memory<byte> _buffer = new byte[81920];     // can be a field

    public async Task<long> CopyAsync(Stream from, Stream to, CancellationToken ct)
    {
        long total = 0;
        int read;
        while ((read = await from.ReadAsync(_buffer, ct)) > 0)   // survives the await
        {
            UpdateChecksum(_buffer.Span[..read]);                  // .Span for sync work
            await to.WriteAsync(_buffer[..read], ct);
            total += read;
        }
        return total;
    }

    private void UpdateChecksum(ReadOnlySpan<byte> data) { /* ... */ }
}
`
    ]
  },

  'ref-structs': {
    details: [
      "C# normally hides references from you: you get references to objects, but never a reference to a variable, a field or an array element. **Ref features** expose those references directly so performance-sensitive code can read and write data in place, without copying structs or allocating.",
      "### ref locals and ref returns",
      "`ref var x = ref array[i];` makes `x` an alias for the array element: writing to `x` writes to the array. A method can `return ref` to an element of an array or a field, and callers can then modify it in place. This is how `Span<T>`'s indexer and `CollectionsMarshal` helpers let you update large structs or dictionary values without copying them out and back.",
      "### ref structs and ref fields",
      "A `ref struct` is a value type that must stay on the stack. That restriction is what allows it to contain references to stack memory safely, and since C# 11 it can hold `ref` fields directly, which is how `Span<T>` itself is now written in C#. C# 13 relaxed some rules: ref structs can appear in async methods and iterators (as long as they are not alive across an `await` or `yield`), can implement interfaces, and can be generic arguments when the type parameter declares `allows ref struct`.",
      "### Escape analysis and scoped",
      "The compiler tracks how far each reference may 'escape': only within the current method, or back to the caller. It rejects code that could return a reference to a dead stack frame. `scoped` on a parameter or local promises that the reference will not escape the method, which lets callers pass stack-allocated memory where the compiler would otherwise have to assume the worst. These rules can feel strict, but they turn what would be memory-corruption bugs in C or C++ into compile errors."
    ],
    examples: [
      c`
var map = new SeatMap();
ref Seat seat = ref map[4, 7];        // an alias for the element inside the array
seat.IsReserved = true;               // modifies the array element: no copy
seat.HeldBy = "booking-981";
Console.WriteLine(map[4, 7].HeldBy);  // booking-981

public struct Seat { public bool IsReserved; public string? HeldBy; }

public sealed class SeatMap
{
    private readonly Seat[] _seats = new Seat[20 * 30];
    public ref Seat this[int row, int col] => ref _seats[row * 30 + col];   // ref return
}
`,
      c`
// C# 13: spans are allowed in async methods, as long as no await happens while one is alive
public async Task<int> CountLinesAsync(Stream input, CancellationToken ct)
{
    var buffer = new byte[4096];
    int read = await input.ReadAsync(buffer, ct);

    ReadOnlySpan<byte> data = buffer.AsSpan(0, read);   // fine: no await below while it is used
    int lines = data.Count((byte)'\n');

    // await Task.Yield(); Console.WriteLine(data.Length);
    // error CS4007: Instance of type 'ReadOnlySpan<byte>' cannot be preserved across 'await'
    return lines;
}
`,
      c`
// A writer over the caller's buffer; the ref field updates the caller's position variable
Span<char> line = stackalloc char[128];
int pos = 0;
var writer = new CsvRowWriter(line, ref pos);
writer.Write("ORD-1042");
writer.Write("18.90");
Console.WriteLine(line[..pos].ToString());     // ORD-1042,18.90

public ref struct CsvRowWriter
{
    private readonly Span<char> _buffer;
    private ref int _position;                 // ref field (C# 11)

    public CsvRowWriter(Span<char> buffer, ref int position)
    {
        _buffer = buffer;
        _position = ref position;
    }

    public void Write(ReadOnlySpan<char> value)
    {
        if (_position > 0) _buffer[_position++] = ',';
        value.CopyTo(_buffer[_position..]);
        _position += value.Length;
    }
}
`,
      c`
var writer = new SkuWriter(new char[64]);   // writer over a heap buffer
Span<char> prefix = stackalloc char[4];     // stack memory
"BEAN".CopyTo(prefix);
writer.Append(prefix);                      // allowed only because the parameter is scoped
writer.Append("-1KG");
Console.WriteLine(writer.Written.ToString());   // BEAN-1KG

public ref struct SkuWriter(Span<char> buffer)
{
    private readonly Span<char> _buffer = buffer;
    private int _pos;

    // Without 'scoped' the compiler must assume 'part' might be stored in this writer,
    // and would reject passing stack memory (error CS8350).
    public void Append(scoped ReadOnlySpan<char> part)
    {
        part.CopyTo(_buffer[_pos..]);
        _pos += part.Length;
    }

    public readonly ReadOnlySpan<char> Written => _buffer[.._pos];
}
`,
      c`
var unitsSold = new Dictionary<string, int>(StringComparer.Ordinal);

foreach (var line in todaysOrderLines)
{
    // One hash lookup that returns a reference to the value slot (added as 0 if missing)
    ref int units = ref CollectionsMarshal.GetValueRefOrAddDefault(unitsSold, line.Sku, out _);
    units += line.Quantity;
}

// Instead of: unitsSold[sku] = unitsSold.GetValueOrDefault(sku) + qty;  (two lookups)
// Never add or remove entries while holding the ref: it could point at a stale slot.
`
    ]
  },

  'boxing-allocations': {
    details: [
      "Every heap allocation has a cost: the allocation itself is cheap, but each object adds work for the garbage collector, and frequent gen 0 collections add latency to request processing. In most code this does not matter. In hot paths that run millions of times (parsers, middleware, logging, per-item loops over large data) hidden allocations are often the biggest performance problem.",
      "### Boxing",
      "Boxing happens when a value type is converted to `object` or to an interface it implements: the runtime allocates a heap object and copies the value into it. It is implicit, so it is easy to miss. Classic sources are non-generic collections, `object` parameters (including `params object[]` in `string.Format` and older logging APIs), calling interface methods on a struct through an interface-typed variable, and `Enum` methods on older runtimes.",
      "### Other hidden allocations",
      "Lambdas that capture variables allocate a closure object and a delegate. LINQ allocates an iterator object per operator and often an enumerator. `params` arrays allocate per call. Iterator methods and `async` methods allocate a state machine when they do not complete synchronously. String concatenation and `ToString()` allocate new strings. Each of these is fine in ordinary code and worth avoiding in the inner loop of a hot path.",
      "### Measure first",
      "Do not guess. BenchmarkDotNet's `[MemoryDiagnoser]` shows bytes allocated per operation, `dotnet-counters` shows allocation rate and GC counts for a running process, and `dotnet-trace` or Visual Studio's allocation profiler shows which call stacks allocate. Fix the top offenders with generics, spans, pooling, static lambdas, interpolated string handlers and source-generated logging, and measure again."
    ],
    examples: [
      c`
int orderId = 1042;
decimal total = 99.50m;

object o = orderId;                                   // box
var legacy = new System.Collections.ArrayList { orderId };   // box
string s = string.Format("Order {0}: {1}", orderId, total);   // object[] + two boxes

IComparable<decimal> comparable = total;               // box: struct seen through an interface
comparable.CompareTo(50m);

var durations = new List<TimeSpan> { TimeSpan.FromSeconds(3), TimeSpan.FromSeconds(1) };
durations.Sort();      // no boxing: Comparer<TimeSpan>.Default is specialised for the struct
`,
      c`
// Boxes on every call: the decimal is passed as an interface
static bool IsOverLimit(IComparable<decimal> amount, decimal limit) =>
    amount.CompareTo(limit) > 0;

// No boxing: the JIT compiles a decimal-specific version and calls CompareTo directly
static bool IsOverLimitGeneric<T>(T amount, T limit) where T : IComparable<T> =>
    amount.CompareTo(limit) > 0;

bool flag = IsOverLimitGeneric(orderTotal, 1_000m);
`,
      c`
// Inside a method called 50,000 times per second, each line allocates:
int threshold = settings.FraudThreshold;
var flagged = orders.Where(o => o.Total > threshold).ToList();  // closure, delegate, iterator, list
int paid = orders.Count(o => o.IsPaid);                         // boxed List<T> enumerator
string key = "orders:" + customerId + ":" + region;             // a new string

// Allocation-free counting over a List<T>
int flaggedCount = 0, paidCount = 0;
foreach (var o in CollectionsMarshal.AsSpan(orders))
{
    if (o.Total > threshold) flaggedCount++;
    if (o.IsPaid) paidCount++;
}
`,
      c`
int orderId = 1042;
decimal total = 99.50m;

string a = string.Format("Order {0} total {1:N2}", orderId, total);   // object[] + 2 boxes
string b = $"Order {orderId} total {total:N2}";                       // handler: no boxing

// Handlers can skip the work entirely when the message is not needed
Debug.Assert(stock >= 0, $"Negative stock for {sku}: {stock}");   // built only on failure

// ...or format into a stack buffer with no allocation at all
Span<char> buffer = stackalloc char[32];
buffer.TryWrite($"ORD-{orderId:D8}", out int written);
`,
      c`
using BenchmarkDotNet.Attributes;
using BenchmarkDotNet.Running;

BenchmarkRunner.Run<CacheKeyBenchmarks>();     // dotnet run -c Release

[MemoryDiagnoser]
public class CacheKeyBenchmarks
{
    private readonly int _customerId = 1042;
    private readonly string _region = "eu-west";

    [Benchmark(Baseline = true)]
    public string Concat() => "orders:" + _customerId + ":" + _region;

    [Benchmark]
    public string Interpolated() => $"orders:{_customerId}:{_region}";
}
// The report adds an Allocated column (bytes per call). Here Concat also allocates
// the temporary string for _customerId; the interpolated version does not.
`
    ]
  },

  'struct-performance': {
    details: [
      "Structs avoid heap allocations, but they are copied whenever they are assigned, passed or returned. For small structs that copy is cheaper than chasing a heap pointer; for large structs, copying on every call can cost more than the allocation you were trying to avoid. A few language features let you keep the benefits of structs while controlling those copies.",
      "### in parameters and defensive copies",
      "An `in` parameter passes a struct by read-only reference: the callee sees the caller's data without a copy and cannot modify it. The catch is that the compiler must guarantee that 'read-only'. If the struct is not marked `readonly`, the compiler cannot be sure that calling a method or property getter on it will not mutate it, so it silently copies the struct first and calls the method on the copy. The same **defensive copy** happens for `readonly` fields of mutable struct types, which can also cause real bugs when a mutating method updates only the copy.",
      "### readonly structs and members",
      "Declaring a `readonly struct` tells the compiler every field is read-only, so no defensive copies are ever needed. If a struct must stay mutable, mark individual non-mutating members `readonly` to get the same benefit for those members. `readonly record struct` is a convenient way to get an immutable value type with equality for free.",
      "### Size and layout",
      "Keep structs small, roughly 16 bytes or less (two references or two `long`s), unless benchmarks show a larger struct still wins. For interop with native code, `[StructLayout]` fixes field order and packing so the bytes match a C definition. `[InlineArray(N)]` (C# 12) declares a fixed-size buffer of any element type stored inline in the struct, which replaces many uses of unsafe `fixed` buffers."
    ],
    examples: [
      c`
// 6 decimals = 96 bytes: worth passing by reference
public readonly record struct PriceBreakdown(
    decimal Base, decimal Vat, decimal Discount,
    decimal Shipping, decimal Insurance, decimal Duty);

static decimal Total(in PriceBreakdown p) =>
    p.Base + p.Vat - p.Discount + p.Shipping + p.Insurance + p.Duty;

var breakdown = new PriceBreakdown(100m, 21m, 10m, 4.95m, 1.50m, 0m);
decimal total = Total(in breakdown);   // passes an 8-byte reference, not 96 bytes
`,
      c`
public struct RequestCounter                  // mutable, NOT readonly
{
    private int _count;
    public int Increment() => ++_count;
    public int Peek() => _count;
}

public sealed class RateLimiter
{
    private readonly RequestCounter _counter;     // readonly field of a mutable struct

    // Each call works on a hidden defensive COPY of _counter:
    public int Hit() => _counter.Increment();    // always returns 1, the field never changes
    public int Current() => _counter.Peek();     // always 0
}
`,
      c`
// readonly struct: no defensive copies, ever
public readonly struct Money(decimal amount, string currency)
{
    public decimal Amount { get; } = amount;
    public string Currency { get; } = currency;
    public Money Add(Money other) => new(Amount + other.Amount, Currency);
}

// Mutable struct, but the non-mutating member is marked readonly
public struct DeliveryArea
{
    public double MinLat, MaxLat, MinLng, MaxLng;

    public readonly bool Contains(double lat, double lng) =>   // safe on 'in' and readonly fields
        lat >= MinLat && lat <= MaxLat && lng >= MinLng && lng <= MaxLng;

    public void Grow(double degrees) { MinLat -= degrees; MaxLat += degrees; }
}
`,
      c`
using System.Runtime.CompilerServices;

Console.WriteLine(Unsafe.SizeOf<OrderId>());       // 16: copies as cheaply as two longs
Console.WriteLine(Unsafe.SizeOf<Price>());         // 24: still fine
Console.WriteLine(Unsafe.SizeOf<PriceBreakdown>());// 96: pass with 'in', or make it a class

public readonly record struct OrderId(Guid Value);
public readonly record struct Price(decimal Amount, string Currency);
public readonly record struct PriceBreakdown(
    decimal Base, decimal Vat, decimal Discount, decimal Shipping, decimal Insurance, decimal Duty);
`,
      c`
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;

// Must match the C struct a card-terminal SDK uses: field order and 1-byte packing
[StructLayout(LayoutKind.Sequential, Pack = 1)]
public struct TerminalStatus
{
    public byte Code;
    public int AmountCents;
    public short CurrencyNumeric;     // 978 = EUR
}
// Unsafe.SizeOf<TerminalStatus>() == 7 (it would be 12 with default packing)

// C# 12: 8 recently viewed SKUs stored inline, no array allocation
[InlineArray(8)]
public struct RecentSkus
{
    private string? _element0;
}

// var recent = new RecentSkus(); recent[0] = "BEANS-1KG"; foreach (var s in recent) { }
`
    ]
  },

  'array-pool-object-pool': {
    details: [
      "Pooling reuses objects instead of allocating new ones, which reduces GC pressure in code that repeatedly needs the same kind of temporary object. It is most valuable for large buffers (which would land on the Large Object Heap), expensive-to-create objects, and very hot paths. It also adds complexity and the risk of use-after-return bugs, so use it where profiling shows a real allocation problem.",
      "### ArrayPool<T>",
      "`ArrayPool<T>.Shared` is a process-wide, thread-safe pool of arrays bucketed by size. `Rent(n)` returns an array of at least `n` elements (often larger), and `Return(array)` gives it back. Because the array may be longer than requested and may contain data from its previous user, always track the length you actually use, and treat the contents as garbage until you write them. Kestrel, System.Text.Json and `Stream.CopyToAsync` use it internally.",
      "### Rules that prevent pool bugs",
      "Return exactly once, in a `finally` block, so exceptions do not leak arrays. Never touch an array after returning it, because another thread may already be using it; set your variable to null or keep the rent and return close together. Clear arrays that held secrets (passwords, keys, personal data) with `clearArray: true`. Do not return arrays you did not rent.",
      "### Object pools and pooled streams",
      "`ObjectPool<T>` from Microsoft.Extensions.ObjectPool pools arbitrary objects with a policy that decides how to create and reset them; ASP.NET Core uses it for `StringBuilder` instances and more. `RecyclableMemoryStream` replaces `MemoryStream` in high-throughput code by building streams from pooled blocks, avoiding the repeated large allocations and copies that a growing `MemoryStream` causes."
    ],
    examples: [
      c`
using System.Buffers;
using System.Security.Cryptography;

byte[] buffer = ArrayPool<byte>.Shared.Rent(1000);
Console.WriteLine(buffer.Length);       // 1024: the pool hands out size buckets

using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
int read = await upload.ReadAsync(buffer.AsMemory(0, 1000), ct);
hash.AppendData(buffer, 0, read);       // use 'read', never buffer.Length

ArrayPool<byte>.Shared.Return(buffer);
`,
      c`
public static async Task<string> Sha256Async(Stream input, CancellationToken ct)
{
    using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
    byte[] buffer = ArrayPool<byte>.Shared.Rent(81920);
    try
    {
        int read;
        while ((read = await input.ReadAsync(buffer, ct)) > 0)
            hash.AppendData(buffer, 0, read);
        return Convert.ToHexString(hash.GetHashAndReset());
    }
    finally
    {
        ArrayPool<byte>.Shared.Return(buffer);   // on success, exception and cancellation
        // From here on another caller may own this array: do not touch it
    }
}
`,
      c`
byte[] secret = ArrayPool<byte>.Shared.Rent(32);
try
{
    RandomNumberGenerator.Fill(secret.AsSpan(0, 32));
    string apiKey = "sk_live_" + Convert.ToHexString(secret, 0, 32).ToLowerInvariant();
    await apiKeys.StoreHashAsync(merchantId, apiKey, ct);
}
finally
{
    // Wipe the key material so the next renter cannot read it
    ArrayPool<byte>.Shared.Return(secret, clearArray: true);
}
`,
      c`
using Microsoft.Extensions.ObjectPool;

builder.Services.AddSingleton<ObjectPoolProvider, DefaultObjectPoolProvider>();
builder.Services.AddSingleton(sp =>
    sp.GetRequiredService<ObjectPoolProvider>().CreateStringBuilderPool());

public sealed class ReceiptRenderer(ObjectPool<StringBuilder> pool)
{
    public string Render(Order order)
    {
        StringBuilder sb = pool.Get();
        try
        {
            sb.Append("Receipt for ").AppendLine(order.Number);
            foreach (var line in order.Lines)
                sb.Append(line.Quantity).Append(" x ").Append(line.Sku).AppendLine();
            return sb.ToString();
        }
        finally
        {
            pool.Return(sb);    // the policy clears it and discards oversized builders
        }
    }
}
`,
      c`
// Package Microsoft.IO.RecyclableMemoryStream
using System.IO.Compression;
using Microsoft.IO;

public sealed class InvoiceZipper(IInvoiceRenderer renderer)
{
    private static readonly RecyclableMemoryStreamManager Streams = new();

    public async Task WriteZipAsync(IEnumerable<Invoice> invoices, Stream output, CancellationToken ct)
    {
        await using var buffer = Streams.GetStream("invoice-zip");   // pooled blocks
        using (var zip = new ZipArchive(buffer, ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (var invoice in invoices)
            {
                await using var entry = zip.CreateEntry($"{invoice.Number}.pdf").Open();
                await entry.WriteAsync(await renderer.RenderPdfAsync(invoice, ct), ct);
            }
        }
        buffer.Position = 0;
        await buffer.CopyToAsync(output, ct);
    }
}
`
    ]
  },

  'generic-math': {
    details: [
      "Before .NET 7 you could not write one generic `Sum<T>` that works for `int`, `long`, `double` and `decimal`, because there was no way to say 'T supports +'. Libraries resorted to duplicated overloads, code generation or slow `dynamic`. **Generic math** solves this with interfaces that declare operators and static members, made possible by C# 11's static abstract interface members.",
      "### The interface family",
      "`INumber<T>` is the broad one: arithmetic, comparison, parsing, formatting and `Zero`/`One`. Underneath are fine-grained interfaces such as `IAdditionOperators<TSelf, TOther, TResult>`, `IMultiplyOperators<,,>`, `IComparisonOperators<,,>`, `IMinMaxValue<T>`, `IFloatingPoint<T>`, `IBinaryInteger<T>` and `ITrigonometricFunctions<T>`. Constrain to the narrowest set your algorithm needs, which keeps it usable with more types.",
      "### Static members on type parameters",
      "Because the interfaces declare static abstract members, generic code calls them on the type parameter: `T.Zero`, `T.One`, `T.MaxValue`, `T.Parse(...)`, and operators such as `a + b`. Conversions between numeric types go through `T.CreateChecked` (throws on overflow), `CreateSaturating` (clamps to the range) and `CreateTruncating` (wraps), so you choose the overflow behaviour explicitly.",
      "### Performance and your own types",
      "For value-type arguments, the JIT specialises the generic method per type, so `T.Zero` becomes a constant and `+` becomes the native add instruction: generic math code runs as fast as hand-written overloads. You can implement the same interfaces on your own types (`Money`, `Percentage`, vector types) so they work with generic algorithms, and you can declare your own interfaces with `static abstract` members, for example factory methods for strongly typed ids."
    ],
    examples: [
      c`
using System.Numerics;

static T Average<T>(ReadOnlySpan<T> values) where T : INumber<T>
{
    T sum = T.Zero;
    foreach (var v in values) sum += v;
    return sum / T.CreateChecked(values.Length);
}

Console.WriteLine(Average<decimal>([18.90m, 4.50m, 12.00m]));   // 11.80
Console.WriteLine(Average<double>([1.5, 2.5]));                  // 2

// Narrower constraint: this only needs + (and works for Money if Money implements it)
static T AddAll<T>(IEnumerable<T> items, T seed) where T : IAdditionOperators<T, T, T>
{
    foreach (var item in items) seed += item;
    return seed;
}
`,
      c`
static T PercentOf<T>(T amount, T percent) where T : INumber<T> =>
    amount * percent / T.CreateChecked(100);

Console.WriteLine(PercentOf(250m, 15m));          // 37.5
Console.WriteLine(PercentOf(250, 15));            // 37  (integer arithmetic)

// Explicit overflow behaviour when converting
int cents = int.CreateChecked(1_999.0);           // 1999
byte clamped = byte.CreateSaturating(300);        // 255
byte wrapped = byte.CreateTruncating(300);        // 44
// int.CreateChecked(3_000_000_000L)              // OverflowException
`,
      c`
static T SumAll<T>(ReadOnlySpan<T> values) where T : INumber<T>
{
    T total = T.Zero;
    foreach (var v in values) total += v;
    return total;
}

long units = SumAll<long>(unitsPerDay);       // JIT emits a long-specific loop
double km = SumAll<double>(routeLegsKm);      // and a separate double-specific loop

// T.Zero and += are resolved when the JIT compiles each version:
// no boxing, no interface calls, the same machine code as a hand-written overload.
`,
      c`
var id = ParseId<OrderId>("ord_0193f2a4-7c1e-7b52-9d1a-3c5e8f0b2a11");
Console.WriteLine(id);

static T ParseId<T>(string text) where T : IPrefixedId<T> =>
    text.StartsWith(T.Prefix, StringComparison.Ordinal)
        ? T.FromGuid(Guid.Parse(text.AsSpan(T.Prefix.Length)))
        : throw new FormatException($"Expected an id starting with '{T.Prefix}'");

public interface IPrefixedId<TSelf> where TSelf : IPrefixedId<TSelf>
{
    static abstract string Prefix { get; }
    static abstract TSelf FromGuid(Guid value);
}

public readonly record struct OrderId(Guid Value) : IPrefixedId<OrderId>
{
    public static string Prefix => "ord_";
    public static OrderId FromGuid(Guid value) => new(value);
}
`
    ]
  },

  'source-generators': {
    details: [
      "A source generator is a compiler plug-in that runs during the build, inspects your code (syntax trees and semantic model) and adds new C# source files to the compilation. The generated code is compiled together with yours, so it is as fast as hand-written code, visible in the debugger and IDE, and needs no reflection at run time.",
      "### Why they matter",
      "Many frameworks used to discover things at startup with reflection: serializers inspected properties, loggers parsed message templates, regex engines compiled patterns. Source generators move that work to compile time. The result is faster startup, fewer allocations, earlier errors (a bad message template is a compile error) and compatibility with trimming and Native AOT, which cannot rely on run-time reflection or code generation.",
      "### How they hook into your code",
      "Generators can only add code, never modify or delete yours. The usual pattern is that you declare a `partial` class or `partial` method and mark it with an attribute; the generator supplies the other half. Modern generators implement `IIncrementalGenerator`, which describes a pipeline of transformations that the compiler caches, so typing in the IDE only reruns the parts affected by your change. `ForAttributeWithMetadataName` is the efficient way to find attributed declarations.",
      "### Building and debugging",
      "Generators target `netstandard2.0` because they run inside the compiler, which may be hosted by Visual Studio, Rider, `dotnet build` or OmniSharp. Reference them as analyzers. Test them by running the generator against a compilation in a unit test and snapshot-testing the output (Verify.SourceGenerators). Use `EmitCompilerGeneratedFiles` to write the generated files to disk so you can read them."
    ],
    examples: [
      c`
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp.Syntax;

[Generator]
public sealed class EnumNamesGenerator : IIncrementalGenerator
{
    public void Initialize(IncrementalGeneratorInitializationContext context)
    {
        // Only enums marked [FastNames] flow through; other edits do not rerun the output step
        var enums = context.SyntaxProvider.ForAttributeWithMetadataName(
            "Shop.FastNamesAttribute",
            predicate: static (node, _) => node is EnumDeclarationSyntax,
            transform: static (ctx, _) => (INamedTypeSymbol)ctx.TargetSymbol);

        context.RegisterSourceOutput(enums, static (spc, e) =>
        {
            var arms = string.Join("\n", e.GetMembers().OfType<IFieldSymbol>()
                .Select(f => $"        {e.Name}.{f.Name} => \"{f.Name}\","));
            spc.AddSource($"{e.Name}Names.g.cs",
                $"namespace {e.ContainingNamespace};\n" +
                $"public static class {e.Name}Names\n{{\n" +
                $"    public static string ToName(this {e.Name} v) => v switch\n    {{\n" +
                $"{arms}\n        _ => v.ToString()\n    }};\n}}\n");
        });
    }
}
`,
      c`
// You write the declaration...
public static partial class OrderLog
{
    [LoggerMessage(EventId = 1001, Level = LogLevel.Warning,
        Message = "Payment declined for order {OrderId}: {Reason}")]
    public static partial void PaymentDeclined(ILogger logger, int orderId, string reason);
}

// ...the logging generator writes the body into OrderLog.g.cs.
// Generators add members; they can never edit yours, so 'partial' is the hook.
// Usage: OrderLog.PaymentDeclined(logger, 1042, "insufficient funds");
`,
      c`
public static partial class Validators
{
    // Regex source generator: the pattern is compiled to C# at build time
    [GeneratedRegex(@"^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$", RegexOptions.CultureInvariant)]
    public static partial Regex Iban();
}

// System.Text.Json source generator: serializer code with no reflection
[JsonSerializable(typeof(OrderPlaced))]
internal partial class EventsJson : JsonSerializerContext { }

// Interop source generator: marshalling stub written at build time
internal static partial class Sodium
{
    [LibraryImport("libsodium")]
    internal static partial int sodium_init();
}

// Others are switched on in the project file:
//   <EnableRequestDelegateGenerator>true</EnableRequestDelegateGenerator>       (Minimal APIs)
//   <EnableConfigurationBindingGenerator>true</EnableConfigurationBindingGenerator>
`,
      { lang: 'xml', src: c`
<!-- Shop.Generators.csproj -->
<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <!-- Runs inside the compiler, which may be hosted on .NET Framework (Visual Studio) -->
    <TargetFramework>netstandard2.0</TargetFramework>
    <IsRoslynComponent>true</IsRoslynComponent>
    <EnforceExtendedAnalyzerRules>true</EnforceExtendedAnalyzerRules>
  </PropertyGroup>
  <ItemGroup>
    <PackageReference Include="Microsoft.CodeAnalysis.CSharp" Version="4.14.0" PrivateAssets="all" />
  </ItemGroup>
</Project>

<!-- Shop.Api.csproj: use the generator from the same solution -->
<ItemGroup>
  <ProjectReference Include="..\Shop.Generators\Shop.Generators.csproj"
                    OutputItemType="Analyzer"
                    ReferenceOutputAssembly="false" />
</ItemGroup>

<!-- Or ship it on NuGet: add this to Shop.Generators.csproj and run dotnet pack.
     Consumers then install it with a plain PackageReference. -->
<PropertyGroup>
  <IncludeBuildOutput>false</IncludeBuildOutput>
  <SuppressDependenciesWhenPacking>true</SuppressDependenciesWhenPacking>
</PropertyGroup>
<ItemGroup>
  <None Include="$(OutputPath)/$(AssemblyName).dll" Pack="true"
        PackagePath="analyzers/dotnet/cs" Visible="false" />
</ItemGroup>
` },
      { lang: 'xml', src: c`
<PropertyGroup>
  <EmitCompilerGeneratedFiles>true</EmitCompilerGeneratedFiles>
  <CompilerGeneratedFilesOutputPath>Generated</CompilerGeneratedFilesOutputPath>
</PropertyGroup>

<!-- The folder is inside the project, so keep it out of compilation (the
     compiler already has these files in memory) -->
<ItemGroup>
  <Compile Remove="Generated/**" />
</ItemGroup>

<!-- After a build you can read, for example:
     Generated/Microsoft.Extensions.Logging.Generators/.../LoggerMessage.g.cs
     Generated/System.Text.RegularExpressions.Generator/.../RegexGenerator.g.cs -->
` }
    ]
  },

  'expression-trees': {
    details: [
      "Normally a lambda compiles to IL: executable code. If you assign the same lambda to `Expression<Func<...>>`, the compiler instead emits code that builds a tree of objects describing it: a `LambdaExpression` whose body is, say, a `BinaryExpression` comparing a `MemberExpression` with a `ConstantExpression`. That data structure can be inspected, transformed, translated into another language, or compiled into a delegate at run time.",
      "### Queries as data",
      "This is the trick behind `IQueryable`. When you write `db.Orders.Where(o => o.Total > 100)`, EF Core receives the expression tree, walks it and produces SQL. MongoDB's driver produces MongoDB queries from the same kind of tree, and libraries such as AutoMapper, FluentValidation and Moq read expression trees to know which property you meant (`x => x.Email`) without magic strings.",
      "### Building and rewriting trees",
      "The `Expression` class has factory methods (`Expression.Property`, `Expression.Equal`, `Expression.Lambda`) for building trees from scratch, for example a filter or sort chosen by the user at run time. `ExpressionVisitor` walks a tree and lets you replace nodes, which is how you combine two predicates into one, swap parameters, or rewrite method calls into something a provider understands.",
      "### Compiling and limits",
      "`Compile()` turns a tree into a delegate using `System.Reflection.Emit` (or an interpreter on platforms without JIT). It is expensive, typically tens or hundreds of microseconds, so cache compiled delegates. Expression trees support only a subset of C#: no statement bodies, no `async`, no null-conditional operators, no pattern matching in older forms. When you need full C#, use delegates or source generators instead."
    ],
    examples: [
      c`
using System.Linq.Expressions;

Func<Order, bool> asDelegate = o => o.Total > 100m;            // compiled to IL
Expression<Func<Order, bool>> asTree = o => o.Total > 100m;     // compiled to a data structure

Console.WriteLine(asTree.Body);                                // (o.Total > 100)
var body = (BinaryExpression)asTree.Body;
Console.WriteLine(body.NodeType);                              // GreaterThan
Console.WriteLine(((MemberExpression)body.Left).Member.Name);  // Total
Console.WriteLine(((ConstantExpression)body.Right).Value);     // 100
`,
      c`
Expression<Func<Order, bool>> bigRecentOrders =
    o => o.Total > 500m && o.Status == OrderStatus.Paid;

// EF Core receives the tree, not a delegate, and turns it into SQL
string sql = db.Orders.Where(bigRecentOrders).ToQueryString();
// SELECT ... FROM [Orders] AS [o]
// WHERE [o].[Total] > 500.0 AND [o].[Status] = 1

// The same tree could be translated by another provider (MongoDB, OData, Cosmos DB)
`,
      c`
public static class PredicateExtensions
{
    public static Expression<Func<T, bool>> And<T>(
        this Expression<Func<T, bool>> left, Expression<Func<T, bool>> right)
    {
        var x = Expression.Parameter(typeof(T), "x");
        var l = new ReplaceParameter(left.Parameters[0], x).Visit(left.Body);
        var r = new ReplaceParameter(right.Parameters[0], x).Visit(right.Body);
        return Expression.Lambda<Func<T, bool>>(Expression.AndAlso(l, r), x);
    }

    private sealed class ReplaceParameter(ParameterExpression from, ParameterExpression to)
        : ExpressionVisitor
    {
        protected override Expression VisitParameter(ParameterExpression node) =>
            node == from ? to : node;
    }
}

// Product search with optional filters; EF Core still translates the combined tree
Expression<Func<Product, bool>> filter = p => p.IsActive;
if (maxPrice is { } max) filter = filter.And(p => p.Price <= max);
if (category is { } cat) filter = filter.And(p => p.Category == cat);
var results = await db.Products.Where(filter).ToListAsync(ct);
`,
      c`
// GET /products?sort=Price  (validate 'sort' against an allow-list first)
var sorted = products.OrderBy(SortKeys<Product>.For(sort));

public static class SortKeys<T>
{
    private static readonly ConcurrentDictionary<string, Func<T, object?>> Cache = new();

    public static Func<T, object?> For(string property) =>
        Cache.GetOrAdd(property, static name =>
        {
            var x = Expression.Parameter(typeof(T), "x");
            var body = Expression.Convert(Expression.Property(x, name), typeof(object));
            return Expression.Lambda<Func<T, object?>>(body, x).Compile();   // costly: once per name
        });
}
`,
      c`
// Expression<Func<Order, bool>> e1 = o => { return o.Total > 100; };
// error CS0834: A lambda expression with a statement body cannot be converted to an expression tree

// Expression<Func<Order, Task<bool>>> e2 = async o => await fraud.CheckAsync(o);
// error CS1989: Async lambda expressions cannot be converted to expression trees

// Expression<Func<Order, bool>> e3 = o => o.Customer?.IsVip == true;
// error CS8072: An expression tree lambda may not contain a null propagating operator

Expression<Func<Order, bool>> ok = o => o.Customer != null && o.Customer.IsVip;
`
    ]
  },

  'dynamic-dlr': {
    details: [
      "`dynamic` tells the C# compiler to stop checking member access, calls and operators on a value and to resolve them at run time instead. Under the hood the compiler emits calls into the **Dynamic Language Runtime** (DLR), which binds each operation the first time it runs, caches the result per call site, and reuses it for later calls with the same types.",
      "### Where it helps",
      "`dynamic` was added in C# 4 mainly for COM interop with Office, where APIs return `object` everywhere and optional parameters are common, and for interop with dynamic languages such as IronPython. It can also simplify code that works with data whose shape is only known at run time, such as templating engines or quick scripts over loosely structured data.",
      "### What it costs",
      "You lose compile-time checking, IntelliSense and refactoring support; a typo becomes a `RuntimeBinderException` in production. The first call at each site is slow because of binding, later calls are faster but still slower than static calls, and value types get boxed. The DLR depends on run-time code generation and reflection, so `dynamic` is not compatible with trimming or Native AOT.",
      "### Modern alternatives",
      "For JSON whose shape you do not know in advance, use `JsonNode` (mutable DOM) or `JsonElement` (fast read-only DOM) from System.Text.Json. For flexible key-value data, a `Dictionary<string, object?>` is explicit about what it is. For calling members chosen at run time, cached reflection or source generators are faster and safer. Keep `dynamic` for the narrow cases, mostly COM, where it is clearly simpler."
    ],
    examples: [
      c`
// Windows only: generate a revenue report in Excel through COM automation
Type excelType = Type.GetTypeFromProgID("Excel.Application")
    ?? throw new InvalidOperationException("Excel is not installed");
dynamic excel = Activator.CreateInstance(excelType)!;
excel.Visible = false;

dynamic workbook = excel.Workbooks.Add();
dynamic sheet = workbook.Worksheets[1];
sheet.Cells[1, 1].Value = "Monthly revenue";
sheet.Cells[2, 1].Value = 128_450.75;
workbook.SaveAs(@"C:\reports\revenue-2026-12.xlsx");
excel.Quit();
`,
      c`
dynamic order = LoadOrder(1042);

decimal total = order.Totl;     // typo: compiles without a warning...
// Microsoft.CSharp.RuntimeBinder.RuntimeBinderException:
//   'Shop.Order' does not contain a definition for 'Totl'
// ...and fails only when this line runs, possibly in production.
`,
      c`
using System.Dynamic;

// ExpandoObject: an object whose members are added at run time
dynamic row = new ExpandoObject();
var fields = (IDictionary<string, object?>)row;
foreach (var (header, value) in csvHeaders.Zip(csvValues))
    fields[header] = value;
Console.WriteLine(row.Sku);              // works if the file had a "Sku" column

// DynamicObject: you decide what member access means
dynamic settings = new SettingsBag(configuration);
string region = settings.Region;         // reads configuration["Region"]

public sealed class SettingsBag(IConfiguration config) : DynamicObject
{
    public override bool TryGetMember(GetMemberBinder binder, out object? result)
    {
        result = config[binder.Name];
        return result is not null;       // false -> RuntimeBinderException
    }
}
`,
      c`
using System.Text.Json;
using System.Text.Json.Nodes;

// A payment-provider webhook whose payload varies by event type
JsonNode evt = JsonNode.Parse(requestBody)!;
string type = (string)evt["type"]!;
long amountCents = evt["data"]!["object"]!["amount"]!.GetValue<long>();

// JsonDocument / JsonElement: read-only, fast and allocation-light
using var doc = JsonDocument.Parse(requestBody);
bool live = doc.RootElement.TryGetProperty("livemode", out var lm) && lm.GetBoolean();

logger.LogInformation("{Type} for {Amount} (live: {Live})", type, amountCents / 100m, live);
`
    ]
  },

  'unsafe-code': {
    details: [
      "C# normally protects you from memory errors: every array access is bounds-checked, references are always valid, and the GC moves objects behind your back without you noticing. **Unsafe code** opts out of some of those protections in exchange for raw pointer access. It exists for interop with native libraries, for working with memory-mapped files and hardware, and for a few performance-critical algorithms.",
      "### Pointers and pinning",
      "Inside an `unsafe` context you can declare pointers (`byte*`), take addresses with `&`, dereference with `*` and do pointer arithmetic. Because the GC compacts the heap, a pointer to a managed object would become invalid if the object moved. `fixed` pins the object for the duration of a block so the pointer stays valid; long-lived pinning hurts the GC, which is why buffers that stay pinned should come from the Pinned Object Heap or native memory.",
      "### Safe-looking unsafe APIs",
      "Modern .NET offers most of the power of pointers without the `unsafe` keyword: `Span<T>` for views over any memory, `MemoryMarshal.Cast` to reinterpret bytes as other primitive types, `BinaryPrimitives` for endian-aware reads, and `Unsafe` and `MemoryMarshal.GetReference` for reference arithmetic. Note that `Unsafe.*` methods skip checks entirely, so they are just as dangerous as pointers even though they compile without `unsafe`.",
      "### The trade-off",
      "A bug in safe code throws an exception at the point of the mistake. A bug in unsafe code silently corrupts memory and may crash much later, in unrelated code, or become a security vulnerability. Use unsafe code only when a benchmark proves it necessary, keep the unsafe region as small as possible behind a safe API, and test it heavily. Often a span-based version with the JIT's bounds-check elimination is just as fast."
    ],
    examples: [
      { lang: 'xml', src: c`
<!-- Shop.Imaging.csproj -->
<PropertyGroup>
  <AllowUnsafeBlocks>true</AllowUnsafeBlocks>
</PropertyGroup>
<!-- Without it, any 'unsafe' block or pointer type fails with:
     error CS0227: Unsafe code may only appear if compiling with /unsafe -->
` },
      c`
// djb2 checksum over a payload, with a pinned pointer walk
static unsafe uint Checksum(byte[] payload)
{
    uint hash = 5381;
    fixed (byte* start = payload)          // pinned: the GC cannot move payload in this block
    {
        byte* p = start;
        byte* end = start + payload.Length;
        while (p < end)
            hash = (hash << 5) + hash + *p++;
    }
    return hash;                            // unpinned again here
}
`,
      c`
using System.Buffers.Binary;
using System.Runtime.InteropServices;

// A scale sends frames of little-endian 32-bit weight readings (grams)
byte[] frame = await ReadFrameAsync(ct);                        // e.g. 4,096 bytes
ReadOnlySpan<int> grams = MemoryMarshal.Cast<byte, int>(frame); // 1,024 ints, same memory

int heaviest = 0;
foreach (int g in grams) heaviest = Math.Max(heaviest, g);

// Cast uses the machine's byte order; for a defined order, use BinaryPrimitives
int firstReading = BinaryPrimitives.ReadInt32LittleEndian(frame);
`,
      c`
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;

// No 'unsafe' keyword, but no bounds checks either: correct only because i < Length
static long SumUnchecked(ReadOnlySpan<int> values)
{
    ref int start = ref MemoryMarshal.GetReference(values);
    long sum = 0;
    for (int i = 0; i < values.Length; i++)
        sum += Unsafe.Add(ref start, i);
    return sum;
}

// The JIT already removes the bounds check from the simple
// 'for (int i = 0; i < span.Length; i++) sum += span[i];' loop, so measure first.
`,
      c`
static unsafe void Corrupts()
{
    int* prices = stackalloc int[4];
    for (int i = 0; i <= 4; i++)        // off by one
        prices[i] = 100;                // 5th write lands on whatever sits next on the stack
    // No exception here. The damage shows up later, somewhere else, or as a crash.
}

static void Throws()
{
    Span<int> prices = stackalloc int[4];
    for (int i = 0; i <= 4; i++)
        prices[i] = 100;                // IndexOutOfRangeException at exactly this line
}
`
    ]
  },

  'interop-pinvoke': {
    details: [
      "Platform Invoke (P/Invoke) lets managed code call functions exported by native libraries: the operating system's APIs (`kernel32`, `libc`, `libSystem`), or C libraries such as SQLite, libsodium or a hardware vendor's SDK. You declare the native function's signature in C#, and the runtime loads the library, finds the export and marshals arguments across the boundary.",
      "### LibraryImport versus DllImport",
      "`[DllImport]` generated marshalling code at run time. `[LibraryImport]` (.NET 7+) uses a source generator to produce that code at compile time, which is faster, visible in your project, and compatible with Native AOT. You declare a `static partial` method, and analyzers point out signatures the generator cannot handle. New code should use `LibraryImport`.",
      "### Marshalling",
      "Types with the same memory layout in .NET and C (integers, floats, pointers, and structs containing only those) are **blittable**: they are passed as-is, or pinned and passed by pointer, with no conversion. Everything else needs marshalling: `string` must be converted to UTF-8 or UTF-16 and possibly freed afterwards, `bool` has several native representations, arrays of non-blittable types are copied. Prefer blittable signatures, specify string encoding explicitly, and use `Span<T>` parameters for buffers.",
      "### Lifetime and portability",
      "Native handles must be released exactly once, even when exceptions occur, which is what `SafeHandle` guarantees. Library names differ per platform (`sqlite3.dll`, `libsqlite3.so.0`, `libsqlite3.dylib`); the runtime probes common variants, and `NativeLibrary.SetDllImportResolver` lets you take control. NuGet packages ship native binaries under `runtimes/<rid>/native/` so the right one is copied for each target platform."
    ],
    examples: [
      c`
using System.Runtime.InteropServices;

internal static partial class Sodium
{
    [LibraryImport("libsodium")]
    internal static partial int sodium_init();

    [LibraryImport("libsodium")]
    internal static partial void randombytes_buf(Span<byte> buffer, nuint size);
}

if (Sodium.sodium_init() < 0) throw new InvalidOperationException("libsodium failed to start");
Span<byte> nonce = stackalloc byte[24];
Sodium.randombytes_buf(nonce, (nuint)nonce.Length);   // the span is pinned for the call
`,
      c`
// Blittable: same layout in C# and C, so it crosses the boundary as raw bytes
[StructLayout(LayoutKind.Sequential)]
public struct GpsFix
{
    public double Latitude;
    public double Longitude;
    public float SpeedKmh;
    public long TimestampUnixMs;
}

internal static partial class Telematics
{
    // C: int read_fix(gps_fix* out);
    [LibraryImport("libtelematics")]
    internal static partial int read_fix(out GpsFix fix);    // no conversion code at all
}
// bool, char, string and class types are NOT blittable and need marshalling
`,
      c`
internal static partial class LabelPrinter
{
    // C API: int print_label(const char* zpl);   expects UTF-8
    [LibraryImport("libzebra", StringMarshalling = StringMarshalling.Utf8)]
    internal static partial int print_label(string zpl);
}

internal static partial class User32
{
    // Windows "W" APIs take UTF-16
    [LibraryImport("user32.dll", EntryPoint = "MessageBoxW",
        StringMarshalling = StringMarshalling.Utf16)]
    internal static partial int MessageBox(nint hwnd, string text, string caption, uint type);
}
`,
      c`
using Microsoft.Win32.SafeHandles;

using ScannerHandle scanner = Native.scanner_open("/dev/barcode0");   // closed even on exceptions
var buffer = new byte[256];
int len = Native.scanner_read(scanner, buffer, buffer.Length);

internal sealed class ScannerHandle() : SafeHandleZeroOrMinusOneIsInvalid(ownsHandle: true)
{
    protected override bool ReleaseHandle() => Native.scanner_close(handle) == 0;
}

internal static partial class Native
{
    [LibraryImport("libscanner", StringMarshalling = StringMarshalling.Utf8)]
    internal static partial ScannerHandle scanner_open(string device);

    [LibraryImport("libscanner")]
    internal static partial int scanner_read(ScannerHandle h, Span<byte> buffer, int length);

    [LibraryImport("libscanner")]
    internal static partial int scanner_close(nint handle);
}
`,
      c`
// Call once at startup, before the first P/Invoke into the library
NativeLibrary.SetDllImportResolver(typeof(Native).Assembly, (name, assembly, searchPath) =>
{
    if (name != "libscanner") return IntPtr.Zero;          // default probing for others

    string file = OperatingSystem.IsWindows() ? "scanner.dll"
                : OperatingSystem.IsMacOS()   ? "libscanner.dylib"
                :                               "libscanner.so.2";
    string path = Path.Combine(AppContext.BaseDirectory, "native",
                               RuntimeInformation.RuntimeIdentifier, file);
    return NativeLibrary.Load(path);
});
`
    ]
  },

  'native-aot-trimming': {
    details: [
      "**Native AOT** compiles your application ahead of time into a single native executable for one operating system and CPU. There is no JIT and no IL at run time; the runtime's GC and type system are linked in as native code. The benefits are fast startup (tens of milliseconds), lower memory use, a smaller deployment and no dependency on an installed .NET runtime, which suits CLI tools, serverless functions, sidecars and densely packed containers.",
      "### Trimming makes it possible",
      "To produce a small binary, the toolchain **trims** the app: starting from `Main`, it keeps only the code that is statically reachable and removes the rest of your code, your packages and the framework. Anything reached only through reflection (loading a type by name, scanning assemblies, serializing with reflection) may be removed, and the app then fails at run time. The compiler reports risky patterns as IL2xxx (trimming) and IL3xxx (AOT) warnings; an app that publishes with no such warnings is expected to behave the same as under the JIT.",
      "### Writing AOT-friendly code",
      "Replace reflection with source generators: source-generated JSON contexts, `[LoggerMessage]`, `[GeneratedRegex]`, the configuration binding generator and the Minimal API request delegate generator. Prefer explicit registrations to assembly scanning. Avoid `Reflection.Emit`, `Assembly.Load` and `dynamic`. Libraries can set `IsAotCompatible` so their own build runs the analyzers and catches problems before an app does.",
      "### Know the limits",
      "AOT binaries are specific to one runtime identifier, so you publish once per OS and architecture. Some frameworks are not compatible: ASP.NET Core MVC, Razor Pages and Blazor Server need run-time features AOT lacks, while Minimal APIs, gRPC and worker services are supported. Build times are longer, and diagnostics differ slightly (keep the symbol file for crash analysis). Measure whether startup and memory gains matter for your workload before adopting it."
    ],
    examples: [
      { lang: 'sh', src: c`
# Shop.PriceSync.csproj contains <PublishAot>true</PublishAot>
dotnet publish -c Release -r linux-x64

ls -lh bin/Release/net10.0/linux-x64/publish/
# Shop.PriceSync        <- one native executable, no .NET runtime needed
# Shop.PriceSync.dbg    <- symbols for crash analysis (keep, do not ship)

time ./bin/Release/net10.0/linux-x64/publish/Shop.PriceSync --dry-run
# starts in tens of milliseconds instead of a few hundred
` },
      c`
// Works under the JIT, but the trimmer cannot see which type will be loaded
var legacyType = Type.GetType($"Shop.Handlers.{eventName}Handler");
var legacyHandler = Activator.CreateInstance(legacyType!);
// warning IL2057: Unrecognized value passed to the parameter 'typeName' of method
//   'System.Type.GetType(String)'. It's not possible to guarantee the availability of the target type.

// AOT-friendly: an explicit mapping, so every handler type is statically referenced
IEventHandler handler = eventName switch
{
    "OrderPlaced"  => new OrderPlacedHandler(),
    "OrderShipped" => new OrderShippedHandler(),
    _ => throw new NotSupportedException($"No handler for {eventName}")
};
`,
      c`
using System.Text.Json.Serialization;

var builder = WebApplication.CreateSlimBuilder(args);       // trimmed-down, AOT-ready host
builder.Services.AddSingleton<PriceStore>();
builder.Services.ConfigureHttpJsonOptions(o =>
    o.SerializerOptions.TypeInfoResolverChain.Insert(0, ApiJson.Default));

var app = builder.Build();
app.MapGet("/prices/{sku}", (string sku, PriceStore store) =>
    store.Find(sku) is { } price ? Results.Ok(price) : Results.NotFound());
app.Run();

public record Price(string Sku, decimal Amount, string Currency);

[JsonSerializable(typeof(Price))]
internal partial class ApiJson : JsonSerializerContext { }
`,
      { lang: 'xml', src: c`
<!-- Shop.Contracts.csproj: a library that AOT apps will reference -->
<PropertyGroup>
  <IsAotCompatible>true</IsAotCompatible>
  <!-- Turns on the trim, AOT and single-file analyzers for this library's own build -->
</PropertyGroup>

<!-- Now problems appear while building the library, for example:
     warning IL3050: Using member 'JsonSerializer.Serialize<TValue>(TValue, JsonSerializerOptions)'
     which has 'RequiresDynamicCodeAttribute' can break functionality when AOT compiling. -->
` },
      { lang: 'text', src: c`
Native AOT compatibility (ASP.NET Core 10; check the docs for your version)

  Supported        Minimal APIs (with source-generated JSON), gRPC,
                   worker services, console apps, health checks
  Partial          SignalR (JSON protocol; strongly typed hubs not supported)
  Experimental     EF Core (precompiled queries)
  Not supported    MVC controllers and views, Razor Pages, Blazor Server
` }
    ]
  },

  'simd-vectors': {
    details: [
      "SIMD (Single Instruction, Multiple Data) CPU instructions operate on several values at once: one instruction can add four floats, compare eight ints or search sixteen bytes. On x64 these are SSE and AVX; on Arm64 they are AdvSimd (Neon). .NET exposes them through portable vector types (`Vector128<T>`, `Vector256<T>`, `Vector512<T>`, `Vector<T>`) and through platform-specific intrinsics.",
      "### You already use SIMD",
      "A large part of the base library is vectorised: `IndexOf`, `Contains`, `SequenceEqual`, `Count`, `Min`, `Max` and `Sum` on spans and arrays, UTF-8 transcoding, Base64, `string.Equals`, JSON parsing and hashing. Calling these methods is the easiest and most effective way to benefit; hand-written vector code should be reserved for hot loops that no BCL method covers.",
      "### Writing vector code",
      "Portable vector APIs compile to the best available instructions on each CPU and fall back to software when acceleration is missing; check `Vector128.IsHardwareAccelerated` to decide whether the vector path is worthwhile. The typical structure is a main loop that processes one vector-width chunk per iteration, followed by a scalar loop for the leftover elements. Comparisons return masks (all bits set where true) that you combine with bit operations instead of branching.",
      "### Numeric workloads",
      "`TensorPrimitives` in System.Numerics.Tensors provides ready-made vectorised operations over spans: sums, dot products, cosine similarity, softmax, exponentials and more. It is the building block for embedding search, scoring and other AI-adjacent workloads in .NET, and it saves you from writing intrinsics for common math. Always benchmark: vector code wins on large, contiguous data and can lose on tiny inputs."
    ],
    examples: [
      c`
// Each of these already uses SIMD (SSE/AVX on x64, AdvSimd on Arm64)
byte[] export = await File.ReadAllBytesAsync("orders-export.csv");

int rows = export.AsSpan().Count((byte)'\n');                // vectorised count
int firstQuote = export.AsSpan().IndexOf((byte)'"');          // vectorised search
bool unchanged = export.AsSpan().SequenceEqual(previousExport);   // vectorised compare

int[] unitsPerDay = LoadUnitsPerDay();
int total = unitsPerDay.Sum();                                // vectorised for int[]
int bestDay = unitsPerDay.Max();
`,
      c`
using System.Runtime.Intrinsics;

Console.WriteLine(Vector128.IsHardwareAccelerated);   // True on x64 and Arm64
Console.WriteLine(Vector256.IsHardwareAccelerated);   // True with AVX2; False on most Arm64
Console.WriteLine(Vector128<float>.Count);            // 4 floats per vector

var netPrices = Vector128.Create(18.90f, 4.50f, 12.00f, 7.25f);
var grossPrices = netPrices * 1.21f;                  // four multiplications, one instruction
Console.WriteLine(grossPrices.GetElement(1));         // 5.445
`,
      c`
using System.Numerics;
using System.Runtime.Intrinsics;

// How many orders are above a threshold? (totals in cents)
static int CountAbove(ReadOnlySpan<int> totals, int threshold)
{
    int count = 0, i = 0;
    if (Vector128.IsHardwareAccelerated)
    {
        var limit = Vector128.Create(threshold);
        int width = Vector128<int>.Count;
        for (; i <= totals.Length - width; i += width)
        {
            var chunk = Vector128.Create(totals.Slice(i, width));
            var mask = Vector128.GreaterThan(chunk, limit);          // all bits set where true
            count += BitOperations.PopCount(mask.ExtractMostSignificantBits());
        }
    }
    for (; i < totals.Length; i++)                                   // scalar remainder
        if (totals[i] > threshold) count++;
    return count;
}
`,
      c`
// Package System.Numerics.Tensors
using System.Numerics.Tensors;

// Semantic product search: compare a query embedding with every product embedding
float[] query = await embedder.EmbedAsync("dark roast espresso beans", ct);

var topMatches = catalog
    .Select(p => (p.Sku, Score: TensorPrimitives.CosineSimilarity(query, p.Embedding)))
    .OrderByDescending(x => x.Score)
    .Take(5)
    .ToList();

float monthTotal = TensorPrimitives.Sum(dailyRevenue);    // vectorised sum over a float[]
`
    ]
  },

  'assembly-load-context': {
    details: [
      "An `AssemblyLoadContext` (ALC) is a scope into which assemblies are loaded. Every app has a default context; you can create more. Each context can load its own copy of an assembly, even a different version of one already loaded elsewhere, which is the foundation of plug-in systems in modern .NET (it replaced .NET Framework's AppDomains for this purpose).",
      "### Type identity and contracts",
      "A type is identified by its name **and** the assembly instance it came from. If the host and a plug-in each load their own copy of `Shop.Plugins.Abstractions.dll`, their `IShippingCarrierPlugin` interfaces are different types and casts fail. The standard design is therefore: a small contracts assembly loaded once by the host and shared, and plug-in implementations loaded into their own context, which defers to the default context for the shared contracts.",
      "### Resolving dependencies",
      "Plug-ins usually bring their own dependencies, possibly in versions that differ from the host's. `AssemblyDependencyResolver` reads the plug-in's `.deps.json` file (produced by `dotnet build` or `publish`) and resolves managed and native dependencies relative to the plug-in's folder, so each plug-in can use its own versions without conflicts.",
      "### Unloading and limits",
      "A context created with `isCollectible: true` can be unloaded, freeing the memory of its assemblies and allowing their files to be replaced, which enables hot-swapping plug-ins. Unloading only completes when nothing references any type, object, delegate or thread from that context, so leaks are common and need careful testing. ALCs require a JIT, so they do not work with Native AOT; for many scenarios, configuration-driven behaviour or out-of-process plug-ins (separate services) are simpler and more robust."
    ],
    examples: [
      c`
// Shop.Plugins.Abstractions.dll: referenced by the host AND every plug-in
public interface IShippingCarrierPlugin
{
    string CarrierCode { get; }
    Task<decimal> QuoteAsync(Parcel parcel, CancellationToken ct);
}

// Host: load DhlPlugin.dll into its own context; the interface comes from the host
var context = new PluginLoadContext(pluginPath);
var assembly = context.LoadFromAssemblyPath(pluginPath);

var carriers = assembly.GetTypes()
    .Where(t => typeof(IShippingCarrierPlugin).IsAssignableFrom(t) && !t.IsAbstract)
    .Select(t => (IShippingCarrierPlugin)Activator.CreateInstance(t)!)
    .ToList();
`,
      c`
using System.Reflection;
using System.Runtime.Loader;

public sealed class PluginLoadContext(string pluginPath) : AssemblyLoadContext(isCollectible: true)
{
    private readonly AssemblyDependencyResolver _resolver = new(pluginPath);

    protected override Assembly? Load(AssemblyName name)
    {
        // Shared contract: return null so the default context provides the host's copy
        if (name.Name == "Shop.Plugins.Abstractions") return null;

        string? path = _resolver.ResolveAssemblyToPath(name);   // uses DhlPlugin.deps.json
        return path is null ? null : LoadFromAssemblyPath(path);
    }

    protected override nint LoadUnmanagedDll(string unmanagedDllName)
    {
        string? path = _resolver.ResolveUnmanagedDllToPath(unmanagedDllName);
        return path is null ? 0 : LoadUnmanagedDllFromPath(path);
    }
}
`,
      c`
using System.Runtime.CompilerServices;

var weak = RunPluginOnce("plugins/DhlPlugin/DhlPlugin.dll", parcel);

for (int i = 0; weak.IsAlive && i < 10; i++)
{
    GC.Collect();
    GC.WaitForPendingFinalizers();
}
Console.WriteLine(weak.IsAlive
    ? "Still loaded: something still references a plug-in type"
    : "Unloaded: DhlPlugin.dll can now be replaced");

[MethodImpl(MethodImplOptions.NoInlining)]     // keep plug-in references out of the caller
static WeakReference RunPluginOnce(string path, Parcel parcel)
{
    var ctx = new PluginLoadContext(path);
    var plugin = PluginFactory.Create(ctx.LoadFromAssemblyPath(path));
    Console.WriteLine(plugin.QuoteAsync(parcel, default).GetAwaiter().GetResult());
    ctx.Unload();                              // completes once no references remain
    return new WeakReference(ctx);
}
`,
      c`
// Native AOT has no JIT, so it cannot load new IL at run time:
// LoadFromAssemblyPath throws PlatformNotSupportedException in an AOT app.

// A common alternative: each carrier integration runs as its own small service
public sealed class RemoteCarrier(HttpClient http, string code) : IShippingCarrierPlugin
{
    public string CarrierCode => code;

    public async Task<decimal> QuoteAsync(Parcel parcel, CancellationToken ct)
    {
        var response = await http.PostAsJsonAsync($"http://carrier-{code}/quote", parcel, ct);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<decimal>(ct);
    }
}
`
    ]
  }
});
