DN.deepDive({
  'threads-threadpool': {
    details: [
      "A **thread** is the operating system's unit of execution: it has its own stack (1 MB by default on Windows, 8 MB on many Linux systems) and is scheduled onto CPU cores by the OS. Threads are expensive to create and each one consumes memory, so .NET keeps a **thread pool**: a set of reusable worker threads that run short pieces of work queued by tasks, timers, async continuations and ASP.NET Core requests.",
      "### How the pool grows",
      "The pool starts with roughly one thread per core and adds more when work queues up and existing threads are busy. It deliberately adds threads slowly (a hill-climbing algorithm, roughly one or two per second beyond the minimum) to avoid creating hundreds of threads for brief spikes. That is efficient for CPU work but disastrous if threads are **blocked** waiting for I/O: requests queue up, the pool grows slowly, and latency explodes while the CPU sits idle. This is called thread-pool starvation.",
      "### I/O-bound versus CPU-bound",
      "Most server work is I/O-bound: waiting for databases, HTTP calls, files and caches. Async I/O lets a thread start the operation and return to the pool; when the OS signals completion, any free pool thread continues the work. So a few dozen threads can serve thousands of concurrent requests. CPU-bound work (image processing, compression, heavy calculations) genuinely needs a core, and the tools for it are `Task.Run` to move it off a UI thread and `Parallel` or PLINQ to spread it across cores.",
      "### When you still need a Thread",
      "Creating a `Thread` yourself is rare. It makes sense for a long-running loop around a blocking API that would otherwise occupy a pool thread forever, for work that needs a specific apartment state (STA for some COM components), a specific priority, or a large stack. `TaskCreationOptions.LongRunning` gives you a dedicated thread through the task API."
    ],
    examples: [
      c`
// Concurrency: one request waits on three services at the same time (no extra CPU)
var stockTask   = inventory.GetStockAsync(sku, ct);
var priceTask   = pricing.GetPriceAsync(sku, ct);
var reviewsTask = reviews.GetSummaryAsync(sku, ct);
await Task.WhenAll(stockTask, priceTask, reviewsTask);   // takes about the slowest one, not the sum

// Parallelism: resize 400 product photos using every core
Parallel.ForEach(photoPaths,
    new ParallelOptions { MaxDegreeOfParallelism = Environment.ProcessorCount },
    path => Thumbnails.Create(path, width: 320));
`,
      c`
// Each request blocks a pool thread for ~200 ms while the FX service answers
app.MapGet("/rates", (HttpClient http) =>
{
    var json = http.GetStringAsync("https://fx.example.com/latest").Result;   // sync over async
    return Results.Content(json, "application/json");
});
// A burst of 500 requests exhausts the pool. It adds threads slowly,
// so latency climbs to seconds while the CPU is almost idle.
// dotnet-counters: "ThreadPool Queue Length" rising, "ThreadPool Thread Count" creeping up.
`,
      c`
app.MapGet("/rates", async (HttpClient http, CancellationToken ct) =>
{
    // While the network request is in flight no thread is used:
    // the pool thread goes back to serve other requests.
    var json = await http.GetStringAsync("https://fx.example.com/latest", ct);
    return Results.Content(json, "application/json");
});
`,
      c`
// WinForms: keep the window responsive while a CPU-heavy report is built
private async void ExportButton_Click(object? sender, EventArgs e)
{
    exportButton.Enabled = false;
    byte[] pdf = await Task.Run(() => ReportBuilder.BuildAnnualPdf(orders));   // on a pool thread
    await File.WriteAllBytesAsync(saveDialog.FileName, pdf);
    exportButton.Enabled = true;                         // back on the UI thread
}
`,
      c`
// A loop around a blocking serial-port API that runs for the app's whole lifetime
var reader = new Thread(() =>
{
    while (!stopping.IsCancellationRequested)
    {
        string line = scalePort.ReadLine();              // blocks: fine on its own thread
        weights.Writer.TryWrite(ParseGrams(line));
    }
})
{
    IsBackground = true,                                 // does not keep the process alive
    Name = "scale-reader",                               // visible in debuggers and dumps
    Priority = ThreadPriority.AboveNormal
};
reader.Start();
`
    ]
  },

  'tasks': {
    details: [
      "A `Task` represents an operation that will complete in the future, and `Task<T>` one that will produce a value. It is the common currency of asynchronous code in .NET: async methods return tasks, `await` consumes them, and combinators compose them. A task can be running, completed successfully, faulted with an exception, or cancelled.",
      "### Tasks are promises, not threads",
      "A task does not imply a thread. A task returned by `HttpClient.GetAsync` is backed by an I/O operation and uses no thread while it waits. A task returned by `Task.Run` is backed by a delegate running on the thread pool. Code that consumes a task does not need to know which kind it is, which is what makes async composition work.",
      "### Combinators",
      "`Task.WhenAll` waits for a set of tasks and is the standard way to run independent operations concurrently; awaiting it rethrows the first exception, while the task's `Exception` property holds all of them. `Task.WhenAny` completes when the first task finishes, which supports timeouts, hedged requests and racing replicas. `Task.WhenEach` (.NET 9) yields tasks as they complete so you can process results in completion order. `Task.FromResult`, `Task.CompletedTask` and `Task.FromException` create already-completed tasks for synchronous implementations of async interfaces.",
      "### Blocking on tasks",
      "`task.Result`, `task.Wait()` and `GetAwaiter().GetResult()` block the current thread until the task completes. On UI threads and classic ASP.NET this can deadlock; on ASP.NET Core it wastes pool threads and causes starvation. They also wrap exceptions in `AggregateException` (except `GetResult`). In application code, always `await`; reading `.Result` is only safe on a task you know has already completed."
    ],
    examples: [
      c`
var stockTasks = warehouses.Select(w => w.GetStockAsync(sku, ct)).ToList();   // all started
int[] levels = await Task.WhenAll(stockTasks);                                // wait for all
int totalStock = levels.Sum();

// Await rethrows only the FIRST exception; the combined task keeps all of them
var all = Task.WhenAll(stockTasks);
try { await all; }
catch
{
    foreach (var ex in all.Exception!.InnerExceptions)
        logger.LogWarning(ex, "A warehouse did not answer");
}
`,
      c`
// Hedged request: ask two price replicas, keep the first answer, cancel the other
using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
Task<decimal> eu = pricingEu.GetPriceAsync(sku, cts.Token);
Task<decimal> us = pricingUs.GetPriceAsync(sku, cts.Token);

Task<decimal> winner = await Task.WhenAny(eu, us);
cts.Cancel();                          // stop the slower call
decimal price = await winner;          // rethrows if the winner failed
`,
      c`
// Show each carrier's quote to the customer as soon as it arrives (.NET 9)
var quoteTasks = carriers.Select(c => c.QuoteAsync(parcel, ct)).ToList();

await foreach (Task<Quote> finished in Task.WhenEach(quoteTasks))
{
    Quote quote = await finished;
    await hub.Clients.User(userId).SendAsync("quoteReceived", quote, ct);
}
`,
      c`
// An in-memory implementation of an async interface: no async state machine needed
public sealed class InMemoryPriceSource : IPriceSource
{
    private readonly ConcurrentDictionary<string, decimal> _prices = new();

    public Task<decimal?> GetAsync(string sku, CancellationToken ct) =>
        Task.FromResult<decimal?>(_prices.TryGetValue(sku, out var p) ? p : null);

    public Task WarmUpAsync(CancellationToken ct) => Task.CompletedTask;   // nothing to do
}
`,
      c`
// Bad: blocks a thread, can deadlock under a SynchronizationContext,
// and wraps failures in AggregateException
var blocked = orderService.GetAsync(orderId).Result;

// Good
var order = await orderService.GetAsync(orderId, ct);

// .Result is fine only on a task that has already completed
var first = await Task.WhenAny(fetchTask, Task.Delay(500, ct));
if (first == fetchTask) Console.WriteLine(fetchTask.Result);   // no blocking possible
`
    ]
  },

  'async-await': {
    details: [
      "`async` and `await` let you write asynchronous code that reads like synchronous code. The compiler rewrites an async method into a **state machine**: each `await` becomes a point where the method can pause, register a continuation and return to its caller, and later resume exactly where it left off with all local variables intact.",
      "### What happens at an await",
      "When execution reaches `await task`, the awaiter first checks whether the task has already completed. If it has, the method simply continues, synchronously, with no allocation or thread switch. If not, the method stores its state, schedules the rest of the method as a continuation on the task, and returns an incomplete `Task` to its caller. When the awaited operation finishes, the continuation runs, usually on a thread-pool thread (or on the captured synchronization context in UI apps).",
      "### No thread is waiting",
      "For true asynchronous I/O, nothing blocks while the operation is in flight: the request is handed to the OS, and the completion is delivered through an I/O completion port (Windows) or epoll/kqueue (Linux, macOS). That is why a server can have tens of thousands of requests in progress with only a few dozen threads.",
      "### Exceptions and return types",
      "An exception thrown inside an async method is captured in the returned task and rethrown when someone awaits it, preserving the stack trace. That is why async methods should return `Task`, `Task<T>`, `ValueTask` or `ValueTask<T>`: the caller can await completion and observe failures. `async void` has no task to carry exceptions, so they are raised directly on the thread pool and crash the process; it exists only for event handlers. Once a method is async, its callers should await it too, all the way up to the framework entry point."
    ],
    examples: [
      c`
public async Task<Product> GetProductAsync(string sku, CancellationToken ct)
{
    if (_cache.TryGetValue(sku, out Product? cached))
        return cached!;                         // returns a completed task: no await happened

    _logger.LogDebug("Cache miss for {Sku}", sku);       // still running on the caller's thread

    var product = await _db.Products.FindAsync([sku], ct);   // first incomplete await:
                                                              // the caller gets a Task back here
    _cache.Set(sku, product, TimeSpan.FromMinutes(5));        // runs later, as the continuation
    return product!;
}
`,
      c`
using System.Diagnostics;

// 10,000 concurrent operations that each wait 2 seconds (simulated slow supplier calls)
var sw = Stopwatch.StartNew();
var waits = Enumerable.Range(0, 10_000).Select(_ => Task.Delay(2000));
await Task.WhenAll(waits);

Console.WriteLine($"{sw.Elapsed.TotalSeconds:F1} s, pool threads: {ThreadPool.ThreadCount}");
// About 2.0 s with only a handful of pool threads: nothing was blocked while waiting
`,
      c`
Task<Order> lookup = orders.GetAsync(orderId, ct);   // a failure inside GetAsync is stored...
await audit.RecordAsync("order-lookup", orderId, ct);

try
{
    Order order = await lookup;                       // ...and rethrown here, with its stack trace
    return Results.Ok(order);
}
catch (OrderNotFoundException ex)
{
    return Results.NotFound(ex.Message);
}
`,
      c`
// Repository -> service -> endpoint: every layer awaits the one below
public sealed class OrderRepository(ShopDb db)
{
    public async Task<Order?> FindAsync(int id, CancellationToken ct) =>
        await db.Orders.FindAsync([id], ct);
}

public sealed class OrderService(OrderRepository repo)
{
    public async Task<OrderDto?> GetAsync(int id, CancellationToken ct) =>
        await repo.FindAsync(id, ct) is { } order ? OrderDto.From(order) : null;
}

app.MapGet("/orders/{id:int}", async (int id, OrderService svc, CancellationToken ct) =>
    await svc.GetAsync(id, ct) is { } dto ? Results.Ok(dto) : Results.NotFound());
// One .Result anywhere in this chain would block a thread for every request above it.
`,
      c`
// Good: callers can await completion and see failures
public async Task SendReceiptAsync(Order order, CancellationToken ct) =>
    await mailer.SendAsync(order.Email, "Your receipt", Render(order), ct);

// Bad: nobody can await this, and an exception crashes the process
public async void SendReceipt(Order order) =>
    await mailer.SendAsync(order.Email, "Your receipt", Render(order), default);

// The legitimate use: an event handler whose signature must return void
saveButton.Click += async (_, _) => await SaveDraftAsync();
`
    ]
  },

  'cancellation': {
    details: [
      ".NET uses **cooperative cancellation**. A `CancellationTokenSource` owns the decision to cancel; it hands out `CancellationToken` values to the code doing the work. That code checks the token (or passes it to APIs that do) and stops at a safe point. Nothing is ever aborted forcibly, so resources are released and state stays consistent.",
      "### Why it matters on servers",
      "When a client disconnects, a user navigates away, or an upstream timeout fires, continuing the work wastes database connections, CPU and money. ASP.NET Core exposes `HttpContext.RequestAborted`, and binds it automatically to any `CancellationToken` parameter on an endpoint or action. Pass it to EF Core, `HttpClient`, Redis and your own services, and abandoned requests stop consuming resources.",
      "### Timeouts and linking",
      "A source can cancel itself after a delay (`new CancellationTokenSource(timeout)` or `CancelAfter`), which is the standard way to implement timeouts. `CreateLinkedTokenSource` combines tokens, so an operation can stop when the request is aborted **or** a timeout expires **or** the application shuts down. Linked and timed sources hold timers and registrations, so dispose them with `using`.",
      "### Observing cancellation",
      "Cancellation surfaces as `OperationCanceledException` (or the derived `TaskCanceledException`). It is an expected outcome, not a failure: catch it where you can do something sensible (return a fallback, stop a loop during shutdown), check `token.IsCancellationRequested` in the filter so you do not swallow timeouts from elsewhere, and avoid logging it as an error. Long CPU-bound loops should call `token.ThrowIfCancellationRequested()` periodically, because no API will check for them."
    ],
    examples: [
      c`
public async Task<IReadOnlyList<Order>> SearchAsync(string term, CancellationToken ct = default)
{
    var ids = await _searchIndex.QueryAsync(term, ct);           // pass it down...
    return await _db.Orders
        .Where(o => ids.Contains(o.Id))
        .ToListAsync(ct);                                         // ...all the way
}
`,
      c`
// The token fires when the browser tab closes or the client gives up
app.MapGet("/reports/sales",
    async (DateOnly from, DateOnly to, ReportService reports, CancellationToken ct) =>
    {
        var report = await reports.BuildAsync(from, to, ct);   // a 20 s query stops early
        return Results.Ok(report);
    });

// MVC: add a CancellationToken parameter to the action, or use HttpContext.RequestAborted
`,
      c`
public async Task<Quote> QuoteWithFallbackAsync(Parcel parcel)
{
    using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(3));
    try
    {
        return await _carrier.GetQuoteAsync(parcel, cts.Token);
    }
    catch (OperationCanceledException) when (cts.IsCancellationRequested)
    {
        return Quote.StandardRate(parcel);    // the carrier was too slow: use the flat rate
    }
}
`,
      c`
public async Task<Quote> GetQuoteAsync(Parcel parcel, CancellationToken requestAborted)
{
    // Stop when the client disconnects OR after 3 seconds, whichever happens first
    using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(3));
    using var linked = CancellationTokenSource.CreateLinkedTokenSource(requestAborted, timeout.Token);

    return await _http.GetFromJsonAsync<Quote>($"quotes?kg={parcel.WeightKg}", linked.Token)
        ?? throw new InvalidOperationException("The carrier returned an empty quote");
}
`,
      c`
public sealed class OutboxPublisher(IOutbox outbox, ILogger<OutboxPublisher> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            while (!stoppingToken.IsCancellationRequested)
            {
                await outbox.PublishPendingAsync(stoppingToken);
                await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            logger.LogInformation("Outbox publisher stopping");   // shutdown, not an error
        }
    }
}
`
    ]
  },

  'configureawait': {
    details: [
      "By default, `await` captures the current **context** and resumes the rest of the method on it. In UI frameworks (WPF, WinForms, MAUI) that context is a `SynchronizationContext` that posts work back to the UI thread, which is exactly what you need to update controls after an await. In classic ASP.NET (.NET Framework) the context restored request state such as `HttpContext.Current`.",
      "### What ConfigureAwait(false) does",
      "`task.ConfigureAwait(false)` tells the awaiter not to capture the context: the continuation runs on whatever thread completed the task, usually a pool thread. That avoids the cost of posting back to a busy UI thread and, importantly, prevents a classic deadlock when a caller blocks on the task while holding the context.",
      "### Where to use it",
      "**ASP.NET Core** has no synchronization context, so in application code there `ConfigureAwait(false)` changes nothing and can be omitted. **Library code** that may be called from any app model should use `ConfigureAwait(false)` on every await, since it never needs the caller's context and should not deadlock if a UI caller blocks. **UI code** must not use it before touching UI elements, because the continuation could run on a pool thread and UI frameworks throw when controls are accessed from the wrong thread.",
      "### The deadlock, explained",
      "A UI event handler calls `GetDataAsync().Result`. The UI thread blocks waiting for the task. Inside `GetDataAsync`, an `await` completes and wants to resume on the UI thread, which is blocked waiting for that very continuation: neither can proceed. The real fix is to await all the way up instead of blocking. .NET 8 also added `ConfigureAwaitOptions` (`SuppressThrowing`, `ForceYielding`, `ContinueOnCapturedContext`) for finer control."
    ],
    examples: [
      c`
app.MapGet("/diagnostics/context", async () =>
{
    Console.WriteLine(SynchronizationContext.Current is null);   // True in ASP.NET Core

    await Task.Delay(10);                          // resumes on some pool thread
    await Task.Delay(10).ConfigureAwait(false);    // identical behaviour here

    return Results.Ok();
});
`,
      c`
// Shop.Payments.Client: a NuGet package used by ASP.NET Core, WPF and WinForms apps
public async Task<PaymentStatus> GetStatusAsync(string paymentId, CancellationToken ct = default)
{
    using var response = await _http.GetAsync($"payments/{paymentId}", ct).ConfigureAwait(false);
    response.EnsureSuccessStatusCode();

    var dto = await response.Content.ReadFromJsonAsync<PaymentDto>(ct).ConfigureAwait(false);
    return dto!.Status;
}
`,
      c`
// WPF: the continuation must update a control, so keep the default (capture the UI context)
private async void RefreshButton_Click(object sender, RoutedEventArgs e)
{
    var orders = await _api.GetOpenOrdersAsync();
    OrdersGrid.ItemsSource = orders;

    // With .ConfigureAwait(false) on the await above, this line could run on a pool thread:
    // InvalidOperationException: The calling thread cannot access this object
    // because a different thread owns it.
}
`,
      c`
// During shutdown: wait for the last flush to finish, but do not care if it failed.
// _pendingFlush is a plain Task: SuppressThrowing on a Task<T> throws (analyzer CA2261).
await _pendingFlush.ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);

// Always yield, even if the task is already complete (useful to avoid deep recursion)
await _warmUpTask.ConfigureAwait(ConfigureAwaitOptions.ForceYielding);
`,
      c`
// WinForms (the same happens in WPF and classic ASP.NET)
private void LoadButton_Click(object sender, EventArgs e)
{
    var orders = _api.GetOpenOrdersAsync().Result;   // 1. the UI thread blocks here
    grid.DataSource = orders;
}

public async Task<List<Order>> GetOpenOrdersAsync()
{
    var json = await _http.GetStringAsync("orders?status=open");   // 2. completes, and wants to
    return JsonSerializer.Deserialize<List<Order>>(json)!;         //    resume on the UI thread,
}                                                                  // 3. which is blocked: deadlock

// Fix: private async void LoadButton_Click(...) { grid.DataSource = await _api.GetOpenOrdersAsync(); }
`
    ]
  },

  'valuetask': {
    details: [
      "Every async method that returns `Task<T>` and completes asynchronously allocates a `Task` object. Usually that is negligible. But some APIs are called millions of times and complete synchronously most of the time: reading from a buffered stream, a cache hit, a channel that already has items. For those, the allocation becomes measurable, and `ValueTask<T>` exists to remove it.",
      "### How it works",
      "`ValueTask<T>` is a struct that holds either a result (when the operation completed synchronously), a `Task<T>`, or an `IValueTaskSource<T>`, a reusable object that pooled implementations such as sockets and channels use to avoid allocating even in the asynchronous case. If the method finishes synchronously, no heap allocation happens at all.",
      "### The rules",
      "Because the underlying source may be reused, a `ValueTask` may only be consumed **once**. Do not await it twice, do not await it concurrently from several places, do not call `.Result` or `GetAwaiter().GetResult()` before it has completed, and do not store it to await later. If you need any of that, call `.AsTask()` once and use the resulting `Task`. Combinators like `Task.WhenAll` take `Task`, so convert first.",
      "### When to choose it",
      "Use `ValueTask` for interfaces and hot paths where synchronous completion is common or where implementations may pool: `Stream.ReadAsync(Memory<byte>)`, `IAsyncEnumerator<T>.MoveNextAsync`, `IAsyncDisposable.DisposeAsync` and `ChannelReader<T>.ReadAsync` all use it. For ordinary application code, return `Task`: it is simpler, can be awaited many times, and the runtime already caches tasks for common results such as `true`, `false` and zero."
    ],
    examples: [
      c`
public sealed class ExchangeRates(HttpClient http)
{
    private readonly ConcurrentDictionary<string, decimal> _cache = new();

    // Almost every call is a cache hit and completes synchronously: no allocation
    public ValueTask<decimal> GetRateAsync(string pair, CancellationToken ct) =>
        _cache.TryGetValue(pair, out var rate)
            ? ValueTask.FromResult(rate)
            : new ValueTask<decimal>(FetchAsync(pair, ct));

    private async Task<decimal> FetchAsync(string pair, CancellationToken ct)
    {
        decimal rate = await http.GetFromJsonAsync<decimal>($"rates/{pair}", ct);
        _cache[pair] = rate;
        return rate;
    }
}
`,
      c`
ValueTask<decimal> pending = rates.GetRateAsync("EURUSD", ct);
decimal rate = await pending;                // consume exactly once

// decimal again = await pending;            // undefined: the source may have been reused
// decimal early = pending.Result;           // only safe when pending.IsCompletedSuccessfully
// await Task.WhenAll(pending, other);       // does not compile: WhenAll expects Task
`,
      c`
// Need to await more than once, or combine several? Convert each to a Task once.
Task<decimal> eurUsd = rates.GetRateAsync("EURUSD", ct).AsTask();
Task<decimal> eurGbp = rates.GetRateAsync("EURGBP", ct).AsTask();

decimal[] both = await Task.WhenAll(eurUsd, eurGbp);
`,
      c`
// IAsyncEnumerator<T>.MoveNextAsync returns ValueTask<bool>: lines already in the
// StreamReader's buffer complete synchronously without allocating.
public sealed class OrderFile(string path) : IAsyncEnumerable<Order>, IAsyncDisposable
{
    private readonly StreamReader _reader = new(path);

    public async IAsyncEnumerator<Order> GetAsyncEnumerator(CancellationToken ct = default)
    {
        while (await _reader.ReadLineAsync(ct) is { } line)
            yield return Order.ParseCsv(line);
    }

    public ValueTask DisposeAsync()
    {
        _reader.Dispose();
        return ValueTask.CompletedTask;          // IAsyncDisposable uses ValueTask too
    }
}
`,
      c`
// Default: Task. Simple, awaitable any number of times, works with WhenAll.
public interface IOrderRepository
{
    Task<Order?> FindAsync(int id, CancellationToken ct);
}

// ValueTask: a hot, usually synchronous path where a profiler showed Task allocations
public interface IFrameReader
{
    ValueTask<int> ReadFrameAsync(Memory<byte> buffer, CancellationToken ct);
}
`
    ]
  },

  'async-streams': {
    details: [
      "`IAsyncEnumerable<T>` is a sequence whose elements arrive asynchronously. It combines iterators with `async`/`await`: a producer can await between `yield return` statements, and a consumer uses `await foreach` to process each element as soon as it is available. It fills the gap between `Task<List<T>>` (wait for everything, then process) and an `IEnumerable<T>` that blocks a thread for every item.",
      "### Typical producers",
      "Paging through a REST API, reading a large file line by line, tailing a log, reading database rows as they stream in, receiving gRPC server-streaming responses, and consuming messages from a queue are all natural async streams. Each item can be handled before the next has arrived, so memory stays flat and the first results appear quickly.",
      "### Cancellation and disposal",
      "Async iterators receive cancellation through a parameter marked `[EnumeratorCancellation]`. Consumers can pass a token directly to the method or attach one with `.WithCancellation(ct)`, and the compiler wires it into that parameter. `await foreach` disposes the enumerator when the loop ends, even on `break` or an exception, which runs any `finally` blocks and `using` disposals inside the iterator.",
      "### Framework support",
      "EF Core can stream query results with `AsAsyncEnumerable()`. ASP.NET Core serializes an `IAsyncEnumerable<T>` returned from an endpoint as a JSON array, writing elements as they are produced. SignalR and gRPC support streaming with the same type. In .NET 10, LINQ operators for async streams (`Where`, `Select`, `Take`, `ToListAsync` and more) are built into the base library as `System.Linq.AsyncEnumerable`, replacing the separate System.Linq.Async package."
    ],
    examples: [
      c`
// Like 'tail -f': yields new lines as the application appends them
public async IAsyncEnumerable<string> FollowLogAsync(string path)
{
    using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
    using var reader = new StreamReader(stream);
    while (true)
    {
        var line = await reader.ReadLineAsync();
        if (line is null) { await Task.Delay(500); continue; }   // wait for more data
        yield return line;
    }
}

await foreach (var line in FollowLogAsync("/var/log/shop/api.log"))
    if (line.Contains(" ERR ")) await alerts.NotifyAsync(line);
`,
      c`
public async IAsyncEnumerable<string> FollowLogAsync(
    string path, [EnumeratorCancellation] CancellationToken ct = default)
{
    using var reader = new StreamReader(
        new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite));
    while (!ct.IsCancellationRequested)
    {
        var line = await reader.ReadLineAsync(ct);
        if (line is null) { await Task.Delay(500, ct); continue; }
        yield return line;
    }
}

// The consumer attaches the token; the compiler routes it to the [EnumeratorCancellation] parameter
using var cts = new CancellationTokenSource(TimeSpan.FromMinutes(10));
await foreach (var line in FollowLogAsync("/var/log/shop/api.log").WithCancellation(cts.Token))
    Console.WriteLine(line);
`,
      c`
// Streams a large export: EF Core reads rows while ASP.NET Core writes JSON.
// Memory stays flat even for a million orders.
app.MapGet("/exports/orders/2026", (ShopDb db) =>
    db.Orders
      .AsNoTracking()
      .Where(o => o.PlacedAt.Year == 2026)
      .OrderBy(o => o.Id)
      .Select(o => new OrderRow(o.Id, o.CustomerId, o.Total))
      .AsAsyncEnumerable());

// Response body, written incrementally: [{"id":1,...},{"id":2,...}, ...]
public record OrderRow(int Id, string CustomerId, decimal Total);
`,
      c`
// .NET 10: LINQ over IAsyncEnumerable<T> is part of the base library
IAsyncEnumerable<ShipmentUpdate> updates = carrier.StreamUpdatesAsync(ct);

List<string> delayed = await updates
    .Where(u => u.Status == ShipmentStatus.Delayed)
    .Select(u => u.TrackingNumber)
    .Distinct()
    .Take(20)
    .ToListAsync(ct);
`
    ]
  },

  'parallelism': {
    details: [
      "Parallelism means doing several pieces of CPU work at the same time on different cores. .NET offers `Parallel.For`, `Parallel.ForEach`, `Parallel.ForEachAsync` and PLINQ (`AsParallel()`), all built on the thread pool. They partition the input, run chunks on several threads and wait for all of them to finish.",
      "### When it pays off",
      "Parallelism helps when the work is CPU-bound and there is enough of it: image and video processing, compression, hashing many files, simulations, large in-memory calculations. Each item should take long enough (microseconds or more) that scheduling overhead is small by comparison. For tiny per-item work, a plain loop is usually faster; for I/O-bound work, async concurrency is the right tool, not parallel CPU threads.",
      "### Limiting and sharing",
      "By default the parallel APIs use roughly as many threads as there are cores, and `Parallel.ForEachAsync` defaults to the core count for concurrent async operations. When the work calls a shared resource such as a database or a rate-limited API, set `MaxDegreeOfParallelism` explicitly. Shared mutable state must be thread-safe; the efficient pattern is to accumulate results per worker (thread-local state) and combine them once at the end, instead of locking on every item.",
      "### Async and ordering",
      "`Parallel.ForEach` takes synchronous delegates. Passing an async lambda compiles (it becomes `async void`), but the loop does not wait for the awaits, so it returns early and exceptions crash the process. Use `Parallel.ForEachAsync` for async bodies. PLINQ does not preserve input order unless you add `AsOrdered()`, which costs some throughput, and its results should be consumed with a single enumeration."
    ],
    examples: [
      c`
// Worth it: 50,000 product photos, each needs ~40 ms of CPU to resize
Parallel.ForEach(photoPaths, path => Thumbnails.Resize(path, width: 320));

// Not worth it: summing 1,000 prices takes microseconds in total.
// Partitioning and thread hand-offs make the parallel version slower.
decimal slower = prices.AsParallel().Sum();
decimal faster = prices.Sum();
`,
      c`
// Re-price 20,000 products against a supplier API that allows 8 concurrent calls
await Parallel.ForEachAsync(products, new ParallelOptions
{
    MaxDegreeOfParallelism = 8,
    CancellationToken = ct
},
async (product, token) =>
{
    decimal cost = await supplier.GetCostAsync(product.Sku, token);
    product.Price = PricingRules.FromCost(cost);
});
`,
      c`
// Each worker keeps its own subtotal; the lock is taken once per worker, not once per invoice
decimal grandTotal = 0m;
var gate = new Lock();

Parallel.ForEach(invoices,
    localInit: () => 0m,
    body: (invoice, _, subtotal) => subtotal + InvoiceCalculator.Total(invoice),
    localFinally: subtotal => { lock (gate) grandTotal += subtotal; });

Console.WriteLine(grandTotal);
`,
      c`
// Bug: the async lambda becomes async void. ForEach returns while uploads are still running,
// and an upload exception is thrown on the thread pool and crashes the process.
Parallel.ForEach(invoiceFiles, async file => await blobs.UploadAsync(file));
Console.WriteLine("done");          // printed long before the uploads finish

// Fix
await Parallel.ForEachAsync(invoiceFiles,
    new ParallelOptions { MaxDegreeOfParallelism = 4, CancellationToken = ct },
    async (file, token) => await blobs.UploadAsync(file, token));
`,
      c`
// CPU-heavy scoring of every product for one customer
var scores = products
    .AsParallel()
    .Select(p => (p.Sku, Score: Recommender.Score(p, customerProfile)))
    .ToList();                       // order is NOT guaranteed

var firstHundredInCatalogOrder = products
    .AsParallel()
    .AsOrdered()                     // keeps input order, at some cost
    .Select(p => (p.Sku, Score: Recommender.Score(p, customerProfile)))
    .Take(100)
    .ToList();
`
    ]
  },

  'locking': {
    details: [
      "When several threads read and write the same data, the result depends on timing unless access is coordinated. A **race condition** such as two threads both reading a counter as 5 and both writing 6 loses updates silently. Synchronisation primitives make critical sections run one thread at a time, or make single operations atomic.",
      "### lock and System.Threading.Lock",
      "`lock (obj) { ... }` is the everyday tool: it acquires a monitor, runs the block and releases the monitor even if an exception is thrown. It is fast when uncontended, reentrant for the same thread, and also creates the memory barriers that make writes visible to other threads. Since .NET 9, locking on a dedicated `System.Threading.Lock` instance uses a newer, faster implementation. Always lock on a private object, never on `this`, a `Type` or a string.",
      "### Async-friendly and lock-free options",
      "You cannot `await` inside a `lock` because the continuation might run on another thread, which would release a monitor it does not own. For async critical sections use `SemaphoreSlim(1, 1)` with `await WaitAsync()` and release in `finally`. For single variables, `Interlocked` methods (`Increment`, `Add`, `Exchange`, `CompareExchange`) perform atomic updates without locks. `ReaderWriterLockSlim` lets many readers in at once, which helps only when reads dominate and critical sections are long enough to matter.",
      "### Avoiding deadlocks and contention",
      "A deadlock happens when two threads each hold a lock the other needs. Prevent it by acquiring multiple locks in a consistent global order, by never calling unknown code (callbacks, events, virtual methods) while holding a lock, and by keeping critical sections short. Often the best fix is to avoid shared mutable state altogether: immutable snapshots, message passing with channels, or confining state to one owner."
    ],
    examples: [
      c`
public sealed class InvoiceNumberer(TimeProvider clock)
{
    private readonly Lock _gate = new();      // .NET 9+: faster than locking on an object
    private int _next = 1;

    public string Next()
    {
        lock (_gate)                           // the compiler uses _gate.EnterScope()
        {
            return $"INV-{clock.GetUtcNow():yyyy}-{_next++:D6}";
        }
    }
}
`,
      c`
public sealed class AccessTokenCache(IAuthClient auth)
{
    private readonly SemaphoreSlim _refresh = new(1, 1);
    private AccessToken? _token;

    public async Task<string> GetAsync(CancellationToken ct)
    {
        if (_token is { IsExpired: false }) return _token.Value;

        // lock (_x) { await ...; } does not compile: CS1996 Cannot await in the body of a lock statement
        await _refresh.WaitAsync(ct);
        try
        {
            if (_token is not { IsExpired: false })      // re-check: another caller may have refreshed
                _token = await auth.RequestTokenAsync(ct);
            return _token.Value;
        }
        finally
        {
            _refresh.Release();
        }
    }
}
`,
      c`
public sealed class CheckoutMetrics
{
    private long _orders;
    private long _revenueCents;
    private int _reportRunning;

    public void OrderPlaced(long cents)
    {
        Interlocked.Increment(ref _orders);
        Interlocked.Add(ref _revenueCents, cents);
    }

    // Only one caller wins the 0 -> 1 transition, so only one report runs at a time
    public bool TryStartReport() => Interlocked.CompareExchange(ref _reportRunning, 1, 0) == 0;
    public void EndReport() => Interlocked.Exchange(ref _reportRunning, 0);

    public (long Orders, decimal Revenue) Snapshot() =>
        (Interlocked.Read(ref _orders), Interlocked.Read(ref _revenueCents) / 100m);
}
`,
      c`
// Shipping zones: read on every request, rebuilt once an hour
public sealed class ShippingZones
{
    private readonly ReaderWriterLockSlim _lock = new();
    private Dictionary<string, Zone> _byPostcode = [];

    public Zone? Find(string postcode)
    {
        _lock.EnterReadLock();                  // many readers at once
        try { return _byPostcode.GetValueOrDefault(postcode); }
        finally { _lock.ExitReadLock(); }
    }

    public void Rebuild(IEnumerable<Zone> zones)
    {
        var fresh = zones.ToDictionary(z => z.Postcode);
        _lock.EnterWriteLock();                 // exclusive
        try { _byPostcode = fresh; }
        finally { _lock.ExitWriteLock(); }
    }
}
// For a whole-map swap like this, Volatile.Write of a FrozenDictionary reference is simpler still.
`,
      c`
// Move stock between warehouses. Lock in a fixed order (by id), whatever the direction.
public void Transfer(Warehouse from, Warehouse to, string sku, int quantity)
{
    var (first, second) = from.Id < to.Id ? (from, to) : (to, from);

    lock (first.Gate)
    lock (second.Gate)
    {
        from.Remove(sku, quantity);
        to.Add(sku, quantity);
    }
}
// Without the ordering: thread A locks AMS then waits for RTM,
// thread B locks RTM then waits for AMS, and both wait forever.
`
    ]
  },

  'concurrent-collections': {
    details: [
      "The regular collections (`List<T>`, `Dictionary<TKey, TValue>`) are not safe for concurrent writes: two threads adding at the same time can corrupt internal state, lose items or throw strange exceptions. `System.Collections.Concurrent` provides collections designed for multi-threaded access, using fine-grained locking and lock-free techniques so many threads can work at once.",
      "### Atomic operations, not atomic sequences",
      "Each individual method on a concurrent collection is thread-safe, but combining two calls is not: between `TryGetValue` and an indexer write, another thread can change the value. That is why `ConcurrentDictionary` offers compound operations, `GetOrAdd`, `AddOrUpdate`, `TryUpdate` and `TryRemove` with a value, that perform a read-modify-write as a single atomic step.",
      "### Factories may run twice",
      "`GetOrAdd` and `AddOrUpdate` call your factory delegate outside the internal lock to avoid blocking other threads. Under contention two threads can both run the factory for the same key; only one result is stored and the other is discarded. That is fine for cheap, side-effect-free factories. When creation is expensive or must happen exactly once (opening a connection, calling a paid API), store a `Lazy<T>` and read `.Value`, so the losing `Lazy` is never evaluated.",
      "### Choosing the right tool",
      "`ConcurrentDictionary` is the workhorse for shared caches and counters. `ConcurrentQueue`, `ConcurrentStack` and `ConcurrentBag` are lock-free containers but provide no way to wait for items; for producer/consumer pipelines, `Channel<T>` adds asynchronous waiting and back-pressure. For data that is read constantly and changed rarely, immutable or frozen collections behind a single reference, swapped atomically, give lock-free reads of a consistent snapshot."
    ],
    examples: [
      c`
var productViews = new ConcurrentDictionary<string, int>();

// Race: two threads both read 5 and both write 6, so one view is lost
if (productViews.TryGetValue(sku, out var views)) productViews[sku] = views + 1;
else productViews[sku] = 1;

// Atomic read-modify-write
productViews.AddOrUpdate(sku, addValue: 1, updateValueFactory: (_, current) => current + 1);
`,
      c`
public sealed class PriceListCache(ISupplierApi supplier)
{
    // The factory may run twice under contention; Lazy ensures the supplier is called once
    private readonly ConcurrentDictionary<string, Lazy<Task<PriceList>>> _lists = new();

    public Task<PriceList> GetAsync(string market) =>
        _lists.GetOrAdd(market,
            m => new Lazy<Task<PriceList>>(() => supplier.DownloadPriceListAsync(m)))
        .Value;
}
`,
      c`
// ConcurrentQueue: thread-safe, but consumers must poll for work
var queue = new ConcurrentQueue<EmailJob>();
queue.Enqueue(job);
while (queue.TryDequeue(out var next))
    await mailer.SendAsync(next, ct);       // when empty, the loop simply ends

// Channel: consumers wait asynchronously until work arrives
var channel = Channel.CreateUnbounded<EmailJob>();
await channel.Writer.WriteAsync(job, ct);
await foreach (var next in channel.Reader.ReadAllAsync(ct))
    await mailer.SendAsync(next, ct);
`,
      c`
using System.Collections.Immutable;

// Feature flags: read on every request, changed occasionally from an admin page
public sealed class FeatureFlags
{
    private ImmutableDictionary<string, bool> _flags = ImmutableDictionary<string, bool>.Empty;

    public bool IsEnabled(string flag) => _flags.GetValueOrDefault(flag);   // reads a snapshot, no lock

    public void Set(string flag, bool enabled) =>
        ImmutableInterlocked.AddOrUpdate(ref _flags, flag, enabled, (_, _) => enabled);
}
`
    ]
  },

  'channels': {
    details: [
      "`System.Threading.Channels` provides fast, asynchronous producer/consumer queues. A `Channel<T>` has a `Writer` side and a `Reader` side: producers write items, consumers read them, and both sides can wait asynchronously instead of blocking threads. Channels are the modern in-process building block for pipelines, background work queues and fan-out/fan-in processing.",
      "### Bounded channels and back-pressure",
      "An **unbounded** channel accepts writes immediately and grows without limit, which is simple but risky: if producers outpace consumers, memory grows until the process fails. A **bounded** channel has a capacity; when it is full, `WriteAsync` waits until a consumer makes room. That waiting is back-pressure: it slows producers down to the speed of consumers. `BoundedChannelFullMode` can instead drop the oldest item, the newest item, or the item being written, which suits telemetry where only recent data matters.",
      "### Completion",
      "Writers call `Complete()` (optionally with an exception) to signal that no more items will arrive. Readers usually consume with `await foreach (var item in reader.ReadAllAsync(ct))`, which ends cleanly once the channel is completed and drained. Options such as `SingleReader` and `SingleWriter` let the implementation use faster code paths when you can guarantee them.",
      "### Where channels fit",
      "Use them to decouple a fast front end (an HTTP endpoint) from slow work (generating PDFs, sending email), to build staged pipelines (download, parse, transform, save) with a bounded buffer between stages, and to fan work out to several consumers. They are purely in-memory: anything queued is lost on restart or crash. For work that must survive deployments, or that must be shared between multiple instances, use a durable message broker or an outbox table instead."
    ],
    examples: [
      c`
// Bounded: at most 500 thumbnail jobs waiting. Fast producers wait instead of exhausting memory.
var thumbnails = Channel.CreateBounded<ThumbnailJob>(new BoundedChannelOptions(500)
{
    SingleReader = false,
    SingleWriter = false
});

// Unbounded: WriteAsync never waits. Only safe when consumers reliably keep up.
var auditEvents = Channel.CreateUnbounded<AuditEvent>(
    new UnboundedChannelOptions { SingleReader = true });
`,
      c`
var rows = Channel.CreateBounded<ProductRow>(1_000);
await Task.WhenAll(ProduceAsync(rows.Writer, ct), ConsumeAsync(rows.Reader, ct));

async Task ProduceAsync(ChannelWriter<ProductRow> writer, CancellationToken ct)
{
    try
    {
        await foreach (var row in supplierFeed.ReadRowsAsync(ct))
            await writer.WriteAsync(row, ct);          // waits while the channel is full
        writer.Complete();                             // no more items
    }
    catch (Exception ex) { writer.Complete(ex); }      // readers see the failure
}

async Task ConsumeAsync(ChannelReader<ProductRow> reader, CancellationToken ct)
{
    await foreach (var row in reader.ReadAllAsync(ct)) // ends when completed and drained
        await catalog.UpsertAsync(row, ct);
}
`,
      c`
// Live warehouse temperature dashboard: only recent readings matter
var readings = Channel.CreateBounded<TemperatureReading>(new BoundedChannelOptions(1_000)
{
    FullMode = BoundedChannelFullMode.DropOldest
});

// Payment events must never be dropped: Wait (the default) slows producers down instead
var payments = Channel.CreateBounded<PaymentEvent>(new BoundedChannelOptions(10_000)
{
    FullMode = BoundedChannelFullMode.Wait
});
`,
      c`
builder.Services.AddSingleton(Channel.CreateBounded<ReceiptJob>(1_000));
builder.Services.AddHostedService<ReceiptWorker>();

app.MapPost("/orders/{id:int}/receipt",
    async (int id, Channel<ReceiptJob> jobs, CancellationToken ct) =>
    {
        await jobs.Writer.WriteAsync(new ReceiptJob(id), ct);
        return Results.Accepted();            // answers in milliseconds; the PDF is built later
    });

public sealed class ReceiptWorker(Channel<ReceiptJob> jobs, IServiceScopeFactory scopes) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        await foreach (var job in jobs.Reader.ReadAllAsync(ct))
        {
            await using var scope = scopes.CreateAsyncScope();     // fresh DbContext per job
            await scope.ServiceProvider.GetRequiredService<ReceiptService>().SendAsync(job.OrderId, ct);
        }
    }
}
`,
      c`
// A Channel lives in memory: on a restart or crash, queued jobs are gone.
// Work that must survive deployments goes to a durable broker instead.
await using ServiceBusSender sender = serviceBus.CreateSender("receipts");

var message = new ServiceBusMessage(JsonSerializer.SerializeToUtf8Bytes(new ReceiptJob(orderId)))
{
    MessageId = $"receipt-{orderId}",      // enables duplicate detection on the broker
    ContentType = "application/json"
};
await sender.SendMessageAsync(message, ct);
`
    ]
  },

  'async-pitfalls': {
    details: [
      "Async code is easy to write and easy to get subtly wrong. Most production incidents involving async fall into a handful of patterns. They rarely show up in development, where load is low and there is no synchronization context, and then appear as timeouts, thread-pool starvation, lost exceptions or `ObjectDisposedException`s under real traffic.",
      "### Blocking and async void",
      "Blocking on async code (`.Result`, `.Wait()`, `GetAwaiter().GetResult()`) is the most damaging pattern: under load it starves the thread pool, and under a synchronization context it deadlocks. `async void` methods cannot be awaited, so their callers cannot know when they finish, and their exceptions are rethrown on the thread pool, which terminates the process.",
      "### Lost work",
      "Calling an async method without awaiting it lets it run unobserved: the caller continues before the work finishes, and if it fails, nobody sees the exception. In ASP.NET Core, background work started inside a request often uses scoped services such as `DbContext`; when the request ends, the scope is disposed and the background work crashes. Hand such work to a `Channel` consumed by a `BackgroundService`, an outbox, or a job scheduler, each of which creates its own scope.",
      "### Misusing Task.Run",
      "`Task.Run` moves work to a pool thread. On a server, wrapping I/O-bound or blocking code in it does not make anything faster: the request still waits, and now two threads are involved. Exposing a synchronous method as `FooAsync => Task.Run(Foo)` ('async over sync') hides the blocking from callers. Use real async APIs for I/O, keep synchronous APIs synchronous, and reserve `Task.Run` for CPU-bound work on UI threads or for deliberately offloading CPU work."
    ],
    examples: [
      c`
// Each of these blocks a thread until the task completes
var customer = customers.GetAsync(id).Result;
customers.UpdateAsync(customer).Wait();
var cart = carts.GetAsync(id).GetAwaiter().GetResult();

// ASP.NET Core under load: thread-pool starvation. WPF/WinForms: deadlock.
// Fix: make the calling method async and await each call.
var customer2 = await customers.GetAsync(id, ct);
`,
      c`
// Called at startup to warm the product cache
public async void WarmUpCache()                 // async void: cannot be awaited or caught
{
    var products = await _db.Products.ToListAsync();   // if the database is down...
    _cache.Set("products", products);
}   // ...the exception is rethrown on the thread pool and the process terminates

public async Task WarmUpCacheAsync(CancellationToken ct)   // fix: return Task, await it at startup
{
    var products = await _db.Products.ToListAsync(ct);
    _cache.Set("products", products);
}
`,
      c`
public async Task PlaceOrderAsync(Order order, CancellationToken ct)
{
    await _orders.SaveAsync(order, ct);
    _emails.SendConfirmationAsync(order, ct);
    // warning CS4014: Because this call is not awaited, execution of the current method
    // continues before the call is completed.
    // The method returns before the email is sent, and a failure is never observed.
}

// In Directory.Build.props: <WarningsAsErrors>CS4014</WarningsAsErrors>
`,
      c`
app.MapPost("/orders", async (Order order, ShopDb db) =>
{
    db.Orders.Add(order);
    await db.SaveChangesAsync();

    _ = Task.Run(async () =>                 // outlives the request...
    {
        await Task.Delay(1000);
        order.Status = OrderStatus.Confirmed;
        await db.SaveChangesAsync();         // ...ObjectDisposedException: the request scope is gone
    });

    return Results.Created($"/orders/{order.Id}", order);
});
// Fix: write an OrderPlaced job to a Channel or outbox; a BackgroundService processes it
// in its own scope.
`,
      c`
// Before: pointless in ASP.NET Core. The request still waits, and a second
// pool thread now blocks on the synchronous database call.
app.MapGet("/products/{id:int}", async (int id, ShopDb db) =>
    await Task.Run(() => db.Products.Find(id)));

// After: use the async API directly
app.MapGet("/v2/products/{id:int}", async (int id, ShopDb db, CancellationToken ct) =>
    await db.Products.FindAsync([id], ct));
`,
      c`
// Looks async, but still blocks a pool thread for the whole read
public Task<string> ReadInvoiceTextAsync(string path) =>
    Task.Run(() => File.ReadAllText(path));

// Truly async I/O: no thread is used while the disk works
public Task<string> ReadInvoiceTextAsync(string path, CancellationToken ct) =>
    File.ReadAllTextAsync(path, ct);

// Only a blocking API exists? Expose it as synchronous and let callers decide
public string ExtractLegacyInvoiceText(string path) => _legacyPdf.ExtractText(path);
`
    ]
  },

  'timers': {
    details: [
      ".NET has several timers, and choosing the wrong one causes overlapping runs, missed ticks or untestable code. For server-side background work, the modern answer is `PeriodicTimer` inside a `BackgroundService`, driven by an injected `TimeProvider`.",
      "### PeriodicTimer",
      "`PeriodicTimer` (.NET 6) is designed for async loops: `while (await timer.WaitForNextTickAsync(ct)) { await DoWorkAsync(); }`. Because the loop awaits the work before waiting for the next tick, runs never overlap; if a run takes longer than the period, the next tick is simply delivered immediately afterwards. It respects cancellation, so the loop ends cleanly on shutdown.",
      "### Callback timers",
      "`System.Threading.Timer` invokes a callback on the thread pool every period regardless of whether the previous callback has finished, so slow work leads to concurrent executions that race on shared state. `System.Timers.Timer` wraps it with events and has the same issue. UI timers (`DispatcherTimer`, WinForms `Timer`) tick on the UI thread. If you use a callback timer, guard against re-entry or reschedule it manually after each run.",
      "### Testable time and real schedulers",
      "`TimeProvider` (.NET 8) abstracts the clock and timer creation. `Task.Delay`, `PeriodicTimer`, `CancellationTokenSource.CancelAfter` and `TimeProvider.CreateTimer` accept a provider, so tests can use `FakeTimeProvider` to advance time instantly instead of sleeping. For cron-style schedules, missed-run handling, persistence across restarts or running a job on only one node of a cluster, use a scheduler such as Quartz.NET or Hangfire rather than building one from timers."
    ],
    examples: [
      c`
public sealed class StockSyncService(IStockSync sync, ILogger<StockSyncService> logger)
    : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(1));
        while (await timer.WaitForNextTickAsync(ct))
        {
            try
            {
                await sync.PullFromWarehousesAsync(ct);   // if this takes 90 s, the next run waits
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "Stock sync failed; retrying on the next tick");
            }
        }
    }
}
`,
      c`
// Fires every 10 s on the thread pool, whether or not the previous run has finished
var naive = new Timer(_ => SyncPrices(), null, TimeSpan.Zero, TimeSpan.FromSeconds(10));
// If SyncPrices takes 25 s, three runs overlap and race on the same rows.

// Guarded version: skip a tick while the previous run is still busy
int running = 0;
var guarded = new Timer(_ =>
{
    if (Interlocked.Exchange(ref running, 1) == 1) return;
    try { SyncPrices(); }
    finally { Volatile.Write(ref running, 0); }
}, null, TimeSpan.Zero, TimeSpan.FromSeconds(10));
`,
      c`
public sealed class ReservationExpiry(TimeProvider time, IReservations reservations)
{
    // Seats are held for 15 minutes while the customer pays
    public async Task HoldAsync(Guid reservationId, CancellationToken ct)
    {
        await Task.Delay(TimeSpan.FromMinutes(15), time, ct);
        await reservations.ReleaseIfUnpaidAsync(reservationId, ct);
    }

    public async Task SweepAsync(CancellationToken ct)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(1), time);
        while (await timer.WaitForNextTickAsync(ct))
            await reservations.ReleaseExpiredAsync(time.GetUtcNow(), ct);
    }
}
`,
      c`
// Production: builder.Services.AddSingleton(TimeProvider.System);

[Fact]
public async Task Unpaid_reservation_is_released_after_15_minutes()
{
    var time = new FakeTimeProvider();                // Microsoft.Extensions.TimeProvider.Testing
    var store = new InMemoryReservations();
    var expiry = new ReservationExpiry(time, store);
    var id = store.Hold("seat-14C");

    Task hold = expiry.HoldAsync(id, CancellationToken.None);

    time.Advance(TimeSpan.FromMinutes(14));
    Assert.False(store.IsReleased(id));

    time.Advance(TimeSpan.FromMinutes(1));            // the delay completes instantly
    await hold;
    Assert.True(store.IsReleased(id));
}
`,
      c`
// Quartz.NET: cron schedules, a persistent job store and clustering
builder.Services.AddQuartz(q =>
{
    var job = new JobKey("nightly-invoices");
    q.AddJob<NightlyInvoiceJob>(o => o.WithIdentity(job));
    q.AddTrigger(t => t.ForJob(job).WithCronSchedule("0 0 2 * * ?"));   // 02:00 every day
});
builder.Services.AddQuartzHostedService(o => o.WaitForJobsToComplete = true);

public sealed class NightlyInvoiceJob(InvoiceService invoices) : IJob
{
    public Task Execute(IJobExecutionContext context) =>
        invoices.GenerateForPreviousDayAsync(context.CancellationToken);
}
`
    ]
  },

  'memory-model': {
    details: [
      "A memory model defines when a write made by one thread becomes visible to another, and which reorderings of reads and writes are allowed. Compilers, the JIT and the CPU all reorder and cache memory operations to run faster; on a single thread you can never tell, but another thread observing memory can see operations in a surprising order or not see an update at all.",
      "### Barriers and happens-before",
      "Synchronisation primitives insert **memory barriers** that restrict reordering and force visibility. Releasing a `lock`, any `Interlocked` operation, `Volatile.Write`, completing a `Task` and setting an event all publish prior writes; acquiring a lock, `Volatile.Read` and awaiting a task make them visible to the reader. If two threads communicate only through these mechanisms, you get the intuitive behaviour without thinking about the hardware.",
      "### Hardware differences",
      "x64 processors have a relatively strong memory model: they do not reorder most reads and writes with each other, so racy code often appears to work. Arm64, now common in cloud servers and Apple machines, reorders much more aggressively, and the JIT may also hoist reads out of loops on any platform. Code that relied on luck can start failing when moved to Arm64 or after a runtime upgrade that optimises more.",
      "### Practical rules",
      "Do not share mutable state between threads without synchronisation. Use `CancellationToken` instead of hand-rolled stop flags, locks for compound state, `Interlocked` for counters, and channels or concurrent collections for hand-offs. Reserve `volatile` and lock-free algorithms for specialised code reviewed by people who know the model well. On the performance side, watch for **false sharing**: independent variables written by different cores that sit on the same 64-byte cache line force those cores to keep invalidating each other's caches."
    ],
    examples: [
      c`
public sealed class PriceBook(IPriceLoader loader)
{
    private PriceList? _current;

    public void Reload()
    {
        var fresh = loader.LoadAll();          // build the new list completely...
        Volatile.Write(ref _current, fresh);   // ...then publish it (release semantics)
    }

    public decimal PriceOf(string sku) =>
        Volatile.Read(ref _current)!.Get(sku); // acquire: sees a fully built list
}
// lock, Interlocked and awaiting a Task provide the same visibility guarantees.
`,
      c`
public sealed class Worker
{
    private bool _stop;
    public long Processed;

    public void Run()
    {
        while (!_stop) Processed++;   // the JIT may read _stop once and keep it in a register:
    }                                 // this loop can spin forever after Stop() is called

    public void Stop() => _stop = true;

    // Fix 1: while (!Volatile.Read(ref _stop)) ...
    // Fix 2 (better): pass a CancellationToken and check ct.IsCancellationRequested
}
`,
      c`
public sealed class Handoff
{
    private int _orderId;
    private bool _ready;

    public void Producer() { _orderId = 1042; _ready = true; }
    public void Consumer() { if (_ready) Console.WriteLine(_orderId); }
}
// On x64 this happens to print 1042. On Arm64 (and with JIT optimisations) the
// operations can be reordered, so Consumer may see _ready == true and print 0.

// Correct version
public sealed class SafeHandoff
{
    private int _orderId;
    private bool _ready;

    public void Producer() { _orderId = 1042; Volatile.Write(ref _ready, true); }
    public void Consumer() { if (Volatile.Read(ref _ready)) Console.WriteLine(_orderId); }
}
`,
      c`
// Hand-rolled coordination, e.g. a List guarded by a volatile 'busy' flag and spin loops,
// is a classic source of lost updates and torn state. The BCL has tested building blocks:
public sealed class ImportCoordinator
{
    private readonly Channel<ImportJob> _queue = Channel.CreateUnbounded<ImportJob>();   // hand-off
    private readonly ConcurrentDictionary<string, int> _rowsBySupplier = new();         // shared map
    private readonly Lazy<SupplierCatalog> _catalog = new(SupplierCatalog.Load);        // one-time init
    private readonly Lock _gate = new();                                                // everything else
}
`,
      c`
using System.Runtime.InteropServices;

// Per-worker counters packed side by side share 64-byte cache lines,
// so every increment invalidates the line in the other cores' caches
var packed = new long[Environment.ProcessorCount];
Parallel.For(0, packed.Length, w => { for (int i = 0; i < 50_000_000; i++) packed[w]++; });

// Give each counter its own cache line
var padded = new PaddedCounter[Environment.ProcessorCount];
Parallel.For(0, padded.Length, w => { for (int i = 0; i < 50_000_000; i++) padded[w].Value++; });
// The padded version is typically several times faster.
// Simplest of all: count in a local variable and write the total once at the end.

[StructLayout(LayoutKind.Explicit, Size = 128)]
public struct PaddedCounter { [FieldOffset(64)] public long Value; }
`
    ]
  }
});
