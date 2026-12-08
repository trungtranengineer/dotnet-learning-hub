DN.deepDive({
  'performance-mindset': {
    details: [
      "Performance work is about meeting a goal that matters to users or to the business, at a cost that makes sense. Without a goal, optimisation never ends; without measurement, it usually targets the wrong code. The most effective performance engineers are disciplined about process more than clever about micro-optimisations.",
      "### Start with a goal and a measurement",
      "State the target in terms users feel and operations can measure: 'p95 checkout latency below 400 ms and p99 below 1 s at 300 requests per second, with error rate under 0.1%', or 'the nightly import finishes in under 20 minutes', or 'memory stays under 512 MB per pod'. Averages hide pain, so use percentiles. Measure under realistic load and data volumes, because a query that is instant on 100 rows can take seconds on 10 million.",
      "### Find the bottleneck, then fix the biggest cost",
      "Use evidence to find where time goes: distributed traces show which span dominates a request, profilers show hot methods and allocations, and counters reveal GC pressure or thread-pool starvation. In typical business applications the biggest wins are architectural: removing database round trips (N+1 queries), adding indexes, caching data that is read far more than written, running independent calls concurrently, and paging large results. These often turn seconds into milliseconds, while micro-optimisations shave microseconds.",
      "### Then make hot paths lean, and keep verifying",
      "Once the big costs are gone, code that runs millions of times benefits from fewer allocations: spans instead of substrings, pooled buffers, presized collections, avoiding LINQ and closures in tight loops. Upgrading .NET is the cheapest optimisation of all, since every release brings broad runtime, JIT, GC and library improvements. Verify every change with a benchmark or load test under the same conditions, keep the ones that help, and revert the ones that only add complexity."
    ],
    examples: [
      { lang: 'text', src: c`
Vague:     "The shop should be fast."

Measurable goals, agreed with the business and checked under realistic load:
  Product page    p95 < 200 ms, p99 < 500 ms     at 800 requests/s
  Checkout        p95 < 400 ms, p99 < 1 s        at 300 requests/s, errors < 0.1%
  Nightly import  2 million price rows in < 20 minutes
  Memory          < 512 MB per API pod under peak load

Averages hide the slow tail: if p99 is 3 s, one request in a hundred waits 3 s.
` },
      { lang: 'text', src: c`
Trace: GET /api/orders?customer=cus_381                      412 ms
  ├─ authenticate                                              3 ms
  ├─ SELECT ... FROM orders WHERE customer_id = @p0            9 ms
  ├─ SELECT ... FROM order_lines WHERE order_id = @p0          9 ms  ┐
  ├─ SELECT ... FROM order_lines WHERE order_id = @p0          9 ms  │ 37 more like this:
  ├─ ...                                                             │ an N+1 query, 351 ms
  └─ serialize response                                        6 ms  ┘

Guessing would have pointed at JSON serialization: it could save 6 ms at most.
The trace points at the N+1 query: one Include or projection saves about 340 ms.
` },
      c`
// Before: three independent calls, one after another: 180 + 220 + 150 = about 550 ms
var customer = await customers.GetAsync(id, ct);
var recommendations = await recommender.ForCustomerAsync(id, ct);
var loyalty = await loyaltyApi.GetBalanceAsync(id, ct);

// After: concurrently, so as slow as the slowest call: about 220 ms
var customerTask = customers.GetAsync(id, ct);
var recommendationsTask = recommender.ForCustomerAsync(id, ct);
var loyaltyTask = loyaltyApi.GetBalanceAsync(id, ct);
await Task.WhenAll(customerTask, recommendationsTask, loyaltyTask);

var page = new AccountPage(customerTask.Result, recommendationsTask.Result, loyaltyTask.Result);
// Not on one DbContext: it does not support concurrent operations.
`,
      c`
// Hot path: runs for every line of a 2 GB supplier price feed
// Before: Split allocates an array plus one string per field, for every line
static decimal PriceBefore(string line) =>
    decimal.Parse(line.Split(';')[3], CultureInfo.InvariantCulture);

// After: slice the line as a span; nothing is allocated
static decimal PriceAfter(ReadOnlySpan<char> line)
{
    for (int i = 0; i < 3; i++) line = line[(line.IndexOf(';') + 1)..];
    int end = line.IndexOf(';');
    return decimal.Parse(end < 0 ? line : line[..end], CultureInfo.InvariantCulture);
}

// Presize collections when the count is known, and rent large temporary buffers
var prices = new List<decimal>(capacity: expectedLineCount);
byte[] buffer = ArrayPool<byte>.Shared.Rent(64 * 1024);
try { /* read the feed in 64 KB chunks */ }
finally { ArrayPool<byte>.Shared.Return(buffer); }
`,
      { lang: 'xml', src: c`
<!-- Often the cheapest performance work: change one line and re-run the load test -->
<PropertyGroup>
  <TargetFramework>net10.0</TargetFramework>   <!-- was net8.0 -->
</PropertyGroup>

<!-- Each release brings JIT, GC, LINQ, collections, JSON, regex and ASP.NET Core improvements,
     documented every year in the "Performance Improvements in .NET" posts on the .NET blog.
     Benchmark your own hot paths on both runtimes before and after:
       dotnet run -c Release -f net10.0 -- --runtimes net8.0 net10.0 --filter "*Checkout*" -->
` },
      { lang: 'sh', src: c`
# Same environment, same data, same load: before and after the change
bombardier -c 64 -d 60s -l "https://staging.shop.example/api/products?category=coffee"
# Example output:
#   Latency Distribution
#      50%    11.20ms
#      95%    38.04ms
#      99%    71.51ms

# Scripted user journeys (browse, add to cart, check out) with pass/fail thresholds
k6 run --vus 100 --duration 10m load-tests/checkout-journey.js
# Thresholds in the script, e.g. p(95) of http_req_duration < 400 ms, http_req_failed < 0.1%
# NBomber offers the same kind of load tests written in C#.
` }
    ]
  },

  'string-performance': {
    details: [
      "Strings are immutable, so every `Substring`, `Split`, `Replace`, concatenation or `ToString` creates a new string on the heap. In code that processes files, protocols or high request volumes, these short-lived strings dominate allocation and garbage collection. Modern .NET offers span-based and UTF-8 APIs that do the same work without creating intermediate strings.",
      "### Spans instead of substrings",
      "`ReadOnlySpan<char>` is a view over existing characters. Slicing a span creates no copy, and most parsing and formatting APIs (`int.Parse`, `decimal.TryParse`, `DateOnly.ParseExact`, `TryFormat`) accept spans. .NET 8's `MemoryExtensions.Split` writes field boundaries into a `Span<Range>` instead of allocating an array of strings, so a CSV line can be parsed with zero allocations, creating strings only for values you keep.",
      "### Building strings efficiently",
      "When you know the final length, `string.Create` allocates the string once and lets you write directly into its memory through a span. `StringBuilder` is right for unknown lengths. Interpolated strings are compiled to efficient handlers since C# 10, and `TryWrite` can interpolate straight into a `Span<char>` buffer, often a `stackalloc` buffer, so formatting a log line or CSV row allocates nothing.",
      "### Searching and UTF-8",
      "`SearchValues<T>` (.NET 8) precomputes an optimised, vectorised representation of a set of characters, bytes or (.NET 9) strings, making `IndexOfAny` and `ContainsAny` much faster than ad-hoc loops or arrays. Data usually arrives and leaves as UTF-8 bytes (HTTP bodies, files, JSON), so converting to UTF-16 strings and back is pure overhead. `\"text\"u8` literals, `Utf8JsonWriter`, `Utf8Formatter` and `IUtf8SpanFormattable` work directly on bytes."
    ],
    examples: [
      c`
// "2026-12-08;ORD-1042;BEANS-1KG;3;18.90"
// Before: line.Split(';') allocates an array and five strings, then int.Parse(parts[3])

static (string Sku, int Quantity) ParseLine(string line)
{
    ReadOnlySpan<char> s = line;
    Span<Range> fields = stackalloc Range[6];
    int count = s.Split(fields, ';');                 // .NET 8: field boundaries only, no strings
    if (count < 5) throw new FormatException($"Expected 5 fields, got {count}");

    int quantity = int.Parse(s[fields[3]]);           // parsed straight from the slice
    return (s[fields[2]].ToString(), quantity);       // allocate only what you keep
}
`,
      c`
// "ORD-00001042": one allocation of exactly the right size, written in place
static string OrderReference(int id) =>
    string.Create(12, id, static (span, value) =>
    {
        "ORD-".AsSpan().CopyTo(span);
        value.TryFormat(span[4..], out _, "D8");      // 1042 -> "00001042"
    });

// Compare: "ORD-" + id.ToString("D8") creates the number string first, then the result.
`,
      c`
// Characters that are not allowed in a SKU, precomputed once
private static readonly SearchValues<char> InvalidSkuChars = SearchValues.Create(" ,;\"'<>\t\r\n");

static bool IsValidSku(ReadOnlySpan<char> sku) =>
    sku.Length is > 0 and <= 32 && !sku.ContainsAny(InvalidSkuChars);   // vectorised scan

// .NET 9: search for any of several strings at once
private static readonly SearchValues<string> SpamPhrases =
    SearchValues.Create(["free money", "click here", "limited offer"], StringComparison.OrdinalIgnoreCase);

static bool LooksLikeSpam(string reviewText) => reviewText.AsSpan().ContainsAny(SpamPhrases);
`,
      c`
static void WriteCsvRow(TextWriter writer, Order order)
{
    Span<char> buffer = stackalloc char[128];

    // Interpolates directly into the stack buffer: no intermediate strings
    if (buffer.TryWrite(CultureInfo.InvariantCulture,
            $"{order.Id};{order.Reference};{order.Total:F2}", out int written))
    {
        writer.WriteLine(buffer[..written]);          // TextWriter accepts spans: no string at all
    }
    else
    {
        // Rare: the row did not fit, so fall back to a normal string
        writer.WriteLine(string.Create(CultureInfo.InvariantCulture, $"{order.Id};{order.Reference};{order.Total:F2}"));
    }
}
`,
      c`
// The response leaves as UTF-8 bytes anyway, so write UTF-8 directly
static void WriteStatus(IBufferWriter<byte> output, int orderId, string status)
{
    using var json = new Utf8JsonWriter(output);
    json.WriteStartObject();
    json.WriteNumber("orderId"u8, orderId);    // u8 literal: the name is UTF-8 bytes at compile time
    json.WriteString("status"u8, status);
    json.WriteEndObject();
}

// Format numbers straight into a byte buffer
Span<byte> bytes = stackalloc byte[32];
Utf8Formatter.TryFormat(38.97m, bytes, out int written);    // "38.97" as UTF-8, no string created
`
    ]
  },

  'collection-performance': {
    details: [
      "Collections are everywhere, so small inefficiencies multiply: a list that resizes repeatedly while filling, a dictionary that allocates a string for every lookup, or a loop that allocates an enumerator because it goes through an interface. None of these matter in code that runs once, but on hot paths they show up in profiles as CPU time and garbage collection.",
      "### Sizing and choosing",
      "`List<T>`, `Dictionary<TKey, TValue>`, `HashSet<T>` and `StringBuilder` grow by allocating a larger backing array and copying everything over. Passing the expected capacity avoids those copies. **Frozen collections** (`FrozenDictionary`, `FrozenSet`, .NET 8) analyse their contents when created and pick an optimised layout, so they cost more to build but are faster to read; they suit data that is built once and read many times, such as configuration, lookup tables and permission maps.",
      "### Iterating without overhead",
      "`foreach` over a `List<T>` or array typed as itself uses a struct enumerator or a plain indexed loop, with no allocation and calls the JIT can inline. The same loop over `IEnumerable<T>` boxes the enumerator and makes interface calls for every element, although .NET 10's JIT can remove some of that overhead for arrays. `CollectionsMarshal.AsSpan(list)` exposes the list's backing array as a span for the tightest loops; the list must not be modified while the span is used.",
      "### Lookups without allocations",
      "A common hidden cost is building a string only to look it up: parsing a SKU from a line, then calling `ToString()` to query a dictionary. .NET 9 adds **alternate lookups**: a `Dictionary<string, T>` created with a comparer such as `StringComparer.Ordinal` can be queried with a `ReadOnlySpan<char>` through `GetAlternateLookup<ReadOnlySpan<char>>()`, with no string created. `CollectionsMarshal.GetValueRefOrAddDefault` similarly avoids double lookups when updating counters."
    ],
    examples: [
      c`
// Without a capacity: the backing array grows 4, 8, 16 ... copying every element each time
var slow = new List<InvoiceLine>();

// With a capacity: one allocation of the right size
var lines = new List<InvoiceLine>(order.Lines.Count);
foreach (var line in order.Lines)
    lines.Add(InvoiceLine.From(line));

var productsBySku = new Dictionary<string, Product>(products.Count, StringComparer.Ordinal);
var csv = new StringBuilder(capacity: 64 * order.Lines.Count);
`,
      c`
// Built once at startup, read on every request
private static readonly FrozenDictionary<string, decimal> VatRates = new Dictionary<string, decimal>
{
    ["NL"] = 0.21m, ["DE"] = 0.19m, ["FR"] = 0.20m, ["BE"] = 0.21m, ["ES"] = 0.21m
}.ToFrozenDictionary(StringComparer.OrdinalIgnoreCase);

private static readonly FrozenSet<string> ShipsTo =
    new[] { "NL", "BE", "DE", "FR", "ES", "IT", "AT" }.ToFrozenSet(StringComparer.OrdinalIgnoreCase);

decimal rate = VatRates["nl"];          // faster to read than a Dictionary
bool canShip = ShipsTo.Contains("de");
// Creating a frozen collection costs more than a Dictionary: freeze data that rarely changes.
`,
      c`
public readonly record struct OrderLine(string Sku, int Quantity, decimal UnitPrice);

static decimal Total(List<OrderLine> lines)
{
    decimal total = 0;
    foreach (ref readonly OrderLine line in CollectionsMarshal.AsSpan(lines))
        total += line.Quantity * line.UnitPrice;     // no enumerator, no version checks, no struct copies
    return total;
}
// Do not add or remove items while the span is in use: it points at the list's current array.
`,
      c`
// Through the interface: the List's struct enumerator is boxed (an allocation),
// and every MoveNext and Current is an interface call the JIT may not inline
static decimal TotalViaInterface(IEnumerable<OrderLine> lines)
{
    decimal total = 0;
    foreach (var line in lines) total += line.Quantity * line.UnitPrice;
    return total;
}

// Concrete type: struct enumerator, no allocation, inlinable calls
static decimal TotalViaList(List<OrderLine> lines)
{
    decimal total = 0;
    foreach (var line in lines) total += line.Quantity * line.UnitPrice;
    return total;
}
// Arrays: foreach compiles to an indexed loop. .NET 10's JIT removes some interface overhead
// for arrays, but the concrete type remains the reliable fast path on hot code.
`,
      c`
var stockBySku = new Dictionary<string, int>(StringComparer.Ordinal)
{
    ["BEANS-1KG"] = 12,
    ["FILTER-100"] = 40
};
var bySpan = stockBySku.GetAlternateLookup<ReadOnlySpan<char>>();   // .NET 9

// The SKU is a slice of the line, never turned into a string
ReadOnlySpan<char> line = "2026-12-08;BEANS-1KG;3";
ReadOnlySpan<char> sku = line[11..20];

if (bySpan.TryGetValue(sku, out int onHand))
    Console.WriteLine(onHand);          // 12
`
    ]
  },

  'memory-caching': {
    details: [
      "An in-memory cache keeps the results of expensive operations (database queries, remote calls, computations) in the process's memory so later requests can reuse them. `IMemoryCache` is built into ASP.NET Core and is the fastest cache available, since reading an entry is a dictionary lookup with no serialization or network hop. The trade-offs are that every instance has its own copy, and the data disappears when the process restarts.",
      "### Expiration and size",
      "Every entry needs a policy for how stale it may become. **Absolute expiration** removes an entry at a fixed time, which suits data that changes (prices, exchange rates). **Sliding expiration** removes an entry that has not been accessed for a while, which suits per-user data used in bursts (a shopping cart, a session), and combining it with an absolute limit stops frequently used entries from living forever. Without `SizeLimit`, the cache grows until memory runs out, which is a real risk when keys come from user input such as search terms.",
      "### Stampedes and shared instances",
      "When a popular entry expires, many concurrent requests can miss at once and all run the expensive factory, a **cache stampede** that can overload the database exactly when traffic is highest. `IMemoryCache.GetOrCreateAsync` does nothing to prevent this. `HybridCache` (.NET 9) does: only one caller per key runs the factory while the others wait for its result. Cached objects are returned by reference, so anyone who modifies one changes it for every future reader; cache immutable types or copies.",
      "### Many instances",
      "With several instances behind a load balancer, each instance's memory cache fills and expires independently, so users can see different values depending on which instance serves them. Choose short expirations for data that changes, a distributed cache such as Redis shared by all instances, or `HybridCache`, which combines a fast local cache with a distributed second level and supports tag-based invalidation."
    ],
    examples: [
      c`
// Data that goes stale: never serve it older than 15 minutes
cache.Set($"exchange-rate:{currency}", rate, new MemoryCacheEntryOptions
{
    AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(15)
});

// Data reused while active: keep it while the shopper is browsing...
cache.Set($"cart:{cartId}", cart, new MemoryCacheEntryOptions
{
    SlidingExpiration = TimeSpan.FromMinutes(20),
    AbsoluteExpirationRelativeToNow = TimeSpan.FromHours(2)    // ...but never longer than 2 hours
});
`,
      c`
builder.Services.AddMemoryCache(o => o.SizeLimit = 10_000);   // the unit is yours; here, entries

cache.Set($"search:{term}", results, new MemoryCacheEntryOptions
{
    Size = 1,                                                  // required once SizeLimit is set
    AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(5)
});

// When full, new entries are not added and compaction removes expired and low-priority ones.
// Without a limit, an attacker requesting millions of distinct search terms fills memory.
`,
      c`
// 200 requests miss at the same moment: the 3-second report query runs up to 200 times
var report = await memoryCache.GetOrCreateAsync("sales-report:today", async entry =>
{
    entry.AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(5);
    return await reports.BuildTodayAsync(ct);
});

// HybridCache: one caller runs the factory, the other 199 wait for its result
var sameReport = await hybridCache.GetOrCreateAsync("sales-report:today",
    async token => await reports.BuildTodayAsync(token),
    new HybridCacheEntryOptions { Expiration = TimeSpan.FromMinutes(5) },
    cancellationToken: ct);
`,
      c`
// Bug: the cached instance is shared by every request
Product product = (await cache.GetOrCreateAsync($"product:{sku}", _ => catalog.LoadAsync(sku)))!;
product.Price = ApplyMemberDiscount(product.Price);   // now EVERY customer sees the member price

// Safe: cache immutable data and derive new values from it
public sealed record ProductSnapshot(string Sku, string Name, decimal Price);

ProductSnapshot snapshot = (await cache.GetOrCreateAsync($"product:{sku}", _ => catalog.LoadSnapshotAsync(sku)))!;
var memberView = snapshot with { Price = ApplyMemberDiscount(snapshot.Price) };   // a copy
// HybridCache hands out a fresh copy per call unless the type is marked as immutable.
`,
      { lang: 'text', src: c`
Three instances behind a load balancer, each with its own IMemoryCache (10-minute expiry):

  12:00  an admin changes the price of BEANS-1KG from 18.90 to 16.90
  12:01  instance A: cache miss            -> shows 16.90
         instance B: cached at 11:58       -> shows 18.90 until 12:08
         instance C: cached at 11:55       -> shows 18.90 until 12:05

The same customer refreshes the page and sees two different prices.

Options: shorter expirations for data that changes; a distributed cache (Redis) shared by
every instance; or HybridCache with a Redis second level and RemoveByTagAsync("product:BEANS-1KG").
` }
    ]
  },

  'owasp-aspnet': {
    details: [
      "The OWASP Top 10 lists the most critical web application security risks. ASP.NET Core and EF Core protect against many of them by default, but defaults only help when you do not work around them. Most real vulnerabilities in .NET applications come from a handful of patterns: building queries or commands from strings, rendering untrusted HTML, missing ownership checks, and binding requests straight to entities.",
      "### Injection and XSS",
      "Injection happens when input is interpreted as code: SQL, shell commands, LDAP queries, file paths. EF Core LINQ, Dapper parameters and `FromSql` with interpolation all send values as parameters; danger comes from concatenating strings into `FromSqlRaw`, `ExecuteSqlRaw` or command text, or passing input to a shell. Cross-site scripting (XSS) happens when user content is rendered as HTML or script. Razor and Blazor encode output by default; the risks are `Html.Raw`, `MarkupString`, and JavaScript that inserts strings with `innerHTML`. A Content Security Policy limits the damage by blocking inline and third-party scripts.",
      "### CSRF and access control",
      "Cross-site request forgery tricks a signed-in user's browser into sending a request to your site, relying on cookies being attached automatically. Antiforgery tokens defeat it, and ASP.NET Core adds them to Razor forms and validates them for Minimal API form binding. APIs authenticated with bearer tokens in the `Authorization` header are not exposed in the same way, because browsers never attach that header automatically. Broken access control, the top OWASP risk, is failing to check that the caller may act on a specific resource: being signed in is not permission to read order 123.",
      "### Over-posting and hygiene",
      "Binding a request directly to an entity lets clients set any property the entity has, including `IsAdmin`, `Price` or `TenantId`. Bind to request DTOs that contain only what the client may change. Beyond code, security is operational: HTTPS with HSTS, security headers, patched dependencies (`dotnet list package --vulnerable`), secrets kept out of code, and logging of security-relevant events so attacks are noticed."
    ],
    examples: [
      { name: 'Bad.cs', src: c`
// SQL injection: reference = "x' OR '1'='1" returns every order in the table
var orders = db.Orders.FromSqlRaw("SELECT * FROM orders WHERE reference = '" + reference + "'");

// Command injection: fileName = "x.png; cat /etc/passwd" runs a second command
Process.Start("bash", $"-c \"convert {fileName} thumb.png\"");
` },
      c`
// Razor encodes output by default:     <p>@review.Text</p>
//   "<script>stealCookies()</script>" is displayed as text, never executed.
// Dangerous:                           <p>@Html.Raw(review.Text)</p>   or   (MarkupString)review.Text in Blazor

// If you must render user HTML (rich-text reviews), sanitise it with an allow-list first
var sanitizer = new HtmlSanitizer();                    // package HtmlSanitizer
string safeHtml = sanitizer.Sanitize(review.Html);      // strips <script>, on* handlers, javascript: URLs

// Defence in depth: a Content Security Policy blocks inline and third-party scripts
app.Use(async (ctx, next) =>
{
    ctx.Response.Headers.ContentSecurityPolicy =
        "default-src 'self'; script-src 'self'; object-src 'none'; frame-ancestors 'none'";
    await next();
});
`,
      c`
builder.Services.AddAntiforgery();
var app = builder.Build();
app.UseAntiforgery();

// Minimal API form binding validates the antiforgery token automatically (.NET 8+)
app.MapPost("/account/address", ([FromForm] AddressForm form, AddressService addresses) =>
    addresses.UpdateAsync(form));

// Razor Pages and MVC forms with method="post" emit the hidden token automatically.
// A JSON API that uses a bearer token in the Authorization header is not exposed the same way:
// browsers attach cookies to cross-site requests by themselves, but never Authorization headers.
`,
      c`
// Vulnerable (IDOR): any signed-in customer can read any order by changing the id
app.MapGet("/api/orders/{id:int}", async (int id, ShopDb db) =>
    await db.Orders.FindAsync(id) is { } order ? Results.Ok(order.ToDto()) : Results.NotFound())
   .RequireAuthorization();

// Safe: the query itself is scoped to the caller
app.MapGet("/api/orders/{id:int}", async (int id, ShopDb db, ClaimsPrincipal user) =>
{
    string customerId = user.FindFirstValue("sub")!;
    var order = await db.Orders.SingleOrDefaultAsync(o => o.Id == id && o.CustomerId == customerId);
    return order is null
        ? Results.NotFound()            // 404 rather than 403: do not confirm that the order exists
        : Results.Ok(order.ToDto());
}).RequireAuthorization();
`,
      c`
// Vulnerable: binds the request body straight to the entity, so a body containing
// "isAdmin": true or "loyaltyPoints": 1000000 updates those columns too
app.MapPut("/api/me", async (Customer update, ShopDb db) =>
{
    db.Customers.Update(update);
    await db.SaveChangesAsync();
});

// Safe: a request DTO with only the fields a customer may change
public sealed record UpdateProfileRequest(string Name, string Phone);

app.MapPut("/api/me", async (UpdateProfileRequest request, ShopDb db, ClaimsPrincipal user) =>
{
    string customerId = user.FindFirstValue("sub")!;
    var customer = await db.Customers.SingleAsync(c => c.Id == customerId);
    customer.Name = request.Name;
    customer.Phone = request.Phone;
    await db.SaveChangesAsync();
    return Results.NoContent();
}).RequireAuthorization();
`,
      { name: 'Good.cs', src: c`
if (!app.Environment.IsDevelopment())
    app.UseHsts();                       // Strict-Transport-Security: browsers insist on HTTPS
app.UseHttpsRedirection();

app.Use(async (ctx, next) =>
{
    var headers = ctx.Response.Headers;
    headers.XContentTypeOptions = "nosniff";
    headers.ContentSecurityPolicy = "default-src 'self'; frame-ancestors 'none'";
    headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
    await next();
});

// Security events as structured logs, so they can be alerted on (never log the password)
logger.LogWarning("Failed sign-in for {UserName} from {ClientIp}", userName, clientIp);

// In CI: dotnet list package --vulnerable --include-transitive, plus Dependabot or Renovate
` }
    ]
  },

  'secrets-management': {
    details: [
      "Secrets are values that grant access: database passwords, API keys, signing keys, client secrets, connection strings with credentials. Once a secret is committed to source control, it is in every clone, fork, backup and CI log, and must be considered compromised. Good secrets management keeps secrets out of code and repositories entirely, limits who and what can read them, and makes rotating them routine.",
      "### Development and production",
      "During development, `dotnet user-secrets` stores values in a JSON file in your user profile, outside the repository, and ASP.NET Core loads it automatically when the environment is Development. In production, secrets come from a dedicated store: Azure Key Vault, AWS Secrets Manager, Google Secret Manager, HashiCorp Vault or Kubernetes secrets. These integrate with the configuration system, so code reads `Configuration[\"Payments:ApiKey\"]` the same way in every environment.",
      "### Better than a secret: no secret",
      "**Managed identities** (Azure), IAM roles for service accounts (AWS) and Workload Identity (Google Cloud and Kubernetes) let the platform vouch for your application. The app obtains short-lived tokens automatically and the database, storage account or message broker grants access to that identity, so there is no password to store, leak or rotate. In .NET, `DefaultAzureCredential` and the equivalent AWS and Google SDK credential chains use these identities in the cloud and your developer sign-in locally.",
      "### Rotation, scanning and logging",
      "Rotate secrets on a schedule and immediately when one may have leaked, which is far easier when apps read secrets from a store at startup or reload them. Prevent leaks with secret scanning: GitHub secret scanning and push protection block known key formats from being pushed, and tools such as gitleaks scan history in CI. Finally, keep secrets out of logs, exception messages, telemetry and URLs, where they are copied to many more systems and people."
    ],
    examples: [
      { lang: 'sh', src: c`
cd src/Shop.Api
dotnet user-secrets init                        # adds <UserSecretsId> to Shop.Api.csproj
dotnet user-secrets set "Payments:ApiKey" "test_key_51Hx..."
dotnet user-secrets set "ConnectionStrings:Shop" "Host=localhost;Database=shop;Username=dev;Password=dev"
dotnet user-secrets list

# Stored outside the repository:
#   macOS/Linux: ~/.microsoft/usersecrets/<UserSecretsId>/secrets.json
#   Windows:     %APPDATA%\Microsoft\UserSecrets\<UserSecretsId>\secrets.json
# Loaded automatically when ASPNETCORE_ENVIRONMENT is Development.
` },
      c`
// Azure Key Vault as a configuration source (package Azure.Extensions.AspNetCore.Configuration.Secrets)
builder.Configuration.AddAzureKeyVault(
    new Uri("https://shop-prod-kv.vault.azure.net/"),
    new DefaultAzureCredential());

// The vault secret "ConnectionStrings--Shop" becomes the configuration key "ConnectionStrings:Shop",
// so application code is the same in every environment:
string connectionString = builder.Configuration.GetConnectionString("Shop")!;

// Kubernetes: expose a secret as an environment variable
//   env:
//     - name: ConnectionStrings__Shop
//       valueFrom:
//         secretKeyRef: { name: shop-db, key: connection-string }
`,
      c`
// No password anywhere: the app's managed identity is granted access to each resource
var credential = new DefaultAzureCredential();   // managed identity in Azure, your az login locally

var blobs = new BlobServiceClient(new Uri("https://shopassets.blob.core.windows.net"), credential);
var bus = new ServiceBusClient("shop-prod.servicebus.windows.net", credential);

// Azure SQL with Microsoft.Data.SqlClient, again without a password:
//   "Server=tcp:shop-prod.database.windows.net;Database=Shop;Authentication=Active Directory Default"
// AWS (IAM roles for service accounts) and Google Cloud (Workload Identity) work the same way.
`,
      { lang: 'sh', src: c`
# Scan the whole git history for committed secrets
gitleaks detect --source . --redact
# Example finding:
#   RuleID:  generic-api-key
#   File:    src/Shop.Api/appsettings.Production.json
#   Commit:  3f2a91c

# Response, in this order:
#   1. rotate the key at the provider (it is compromised, whatever happens next)
#   2. store the new key in the vault and redeploy
#   3. remove it from the repository (and history if required)
# Prevent repeats: GitHub secret scanning with push protection, and gitleaks in CI.
` },
      c`
// Leaks the password into every log sink, log backup and support ticket
logger.LogInformation("Connecting with {ConnectionString}", connectionString);

// Log what helps debugging, without the credentials
var csb = new NpgsqlConnectionStringBuilder(connectionString);
logger.LogInformation("Connecting to {Host}/{Database} as {User}", csb.Host, csb.Database, csb.Username);

// Also keep secrets out of URLs (query strings end up in access logs and browser history)
// and out of exception messages. Microsoft.Extensions.Compliance.Redaction can redact
// classified data automatically in logs.
`
    ]
  },

  'password-hashing': {
    details: [
      "Passwords must never be stored in plain text or with reversible encryption. They are stored as the output of a **password hashing function**: a one-way function that is deliberately slow and uses a unique random **salt** per password. If the database leaks, attackers must guess passwords one by one, paying the full cost of the slow function for every guess and every user.",
      "### Why ordinary hashes are wrong",
      "General-purpose hashes such as SHA-256 are designed to be fast: a modern GPU computes billions per second, so a leaked table of SHA-256 password hashes is cracked quickly, even with salts. Password hashing functions add a tunable work factor. **PBKDF2** repeats an HMAC many times (OWASP recommends 600,000 iterations for HMAC-SHA256); **bcrypt** and **scrypt** add cost differently; **Argon2id** is memory-hard, which makes GPU and ASIC attacks much more expensive, and is OWASP's first choice.",
      "### What .NET provides",
      "ASP.NET Core Identity's `PasswordHasher<TUser>` uses PBKDF2 with HMAC-SHA512, a 128-bit random salt and 100,000 iterations (since .NET 7), encoding the algorithm and parameters into the stored string. Verification reports `SuccessRehashNeeded` when a hash used older parameters, so you can upgrade it transparently at the next successful sign-in. `Rfc2898DeriveBytes.Pbkdf2` exposes PBKDF2 directly, and libraries such as Konscious.Security.Cryptography provide Argon2id.",
      "### Comparing and avoiding passwords",
      "When you verify a hash yourself, compare with `CryptographicOperations.FixedTimeEquals`; ordinary comparisons stop at the first differing byte, and that timing difference can leak information. Better still, avoid storing passwords at all: delegating sign-in to an identity provider moves password storage, MFA, passkeys, lockout and breached-password detection to a system built for it."
    ],
    examples: [
      c`
var hasher = new PasswordHasher<Customer>();

string hash = hasher.HashPassword(customer, "correct horse battery staple");
// "AQAAAAIAAYagAAAAE..."  format v3: PBKDF2-HMAC-SHA512, 100,000 iterations, 128-bit salt

var result = hasher.VerifyHashedPassword(customer, customer.PasswordHash, attemptedPassword);
if (result == PasswordVerificationResult.Failed)
    return Results.Unauthorized();

if (result == PasswordVerificationResult.SuccessRehashNeeded)
{
    // Stored with older, weaker parameters: upgrade it now, while we know the password
    customer.PasswordHash = hasher.HashPassword(customer, attemptedPassword);
    await db.SaveChangesAsync(ct);
}
`,
      c`
// Direct PBKDF2, for example to derive an encryption key from a passphrase for an export file
byte[] salt = RandomNumberGenerator.GetBytes(16);

byte[] key = Rfc2898DeriveBytes.Pbkdf2(
    password: passphrase,
    salt: salt,
    iterations: 600_000,                       // OWASP guidance for PBKDF2-HMAC-SHA256
    hashAlgorithm: HashAlgorithmName.SHA256,
    outputLength: 32);                         // a 256-bit key

// Store the salt and iteration count next to the result: they are not secret.
`,
      c`
// Package Konscious.Security.Cryptography.Argon2
byte[] salt = RandomNumberGenerator.GetBytes(16);

using var argon2 = new Argon2id(Encoding.UTF8.GetBytes(password))
{
    Salt = salt,
    DegreeOfParallelism = 1,
    Iterations = 2,
    MemorySize = 19 * 1024       // in KiB: 19 MiB, the OWASP minimum configuration
};
byte[] hash = await argon2.GetBytesAsync(32);

// Store algorithm, parameters, salt and hash together, so the parameters can be raised later.
`,
      c`
byte[] expected = Convert.FromBase64String(stored.Hash);
byte[] actual = Rfc2898DeriveBytes.Pbkdf2(attemptedPassword, stored.Salt, stored.Iterations,
    HashAlgorithmName.SHA256, expected.Length);

bool valid = CryptographicOperations.FixedTimeEquals(actual, expected);

// expected.SequenceEqual(actual) stops at the first differing byte, so response timing reveals
// how many leading bytes matched. FixedTimeEquals always compares every byte.
`,
      c`
// No password table, no hashing parameters to maintain, no reset emails to secure
builder.Services.AddAuthentication(o =>
{
    o.DefaultScheme = CookieAuthenticationDefaults.AuthenticationScheme;
    o.DefaultChallengeScheme = OpenIdConnectDefaults.AuthenticationScheme;
})
.AddCookie()
.AddOpenIdConnect(o =>
{
    o.Authority = "https://login.contoso.example";    // Entra ID, Auth0, Okta, Keycloak...
    o.ClientId = "shop-web";
    o.ResponseType = "code";
});
// The database stores the user's stable subject id ("sub"), not a password hash.
// The provider handles passwords, MFA, passkeys, lockout and breached-password checks.
`
    ]
  },

  'cryptography': {
    details: [
      "Cryptography protects confidentiality (nobody else can read the data), integrity (nobody can change it unnoticed) and authenticity (it came from who you think). .NET's `System.Security.Cryptography` namespace provides well-implemented primitives backed by the operating system's crypto libraries. The hard part is not the algorithms but using them correctly: choosing the right primitive, managing keys and nonces, and avoiding outdated algorithms.",
      "### Start with the Data Protection API",
      "For most application needs, such as protecting cookies, tokens in links, temporary state or small payloads, ASP.NET Core's **Data Protection** API is the right tool. It provides authenticated encryption with automatic key generation, rotation and expiry, purpose strings that isolate different uses from each other, and time-limited payloads. In a multi-instance deployment the key ring must be shared and protected (database, Redis or blob storage, encrypted with Key Vault or certificates), or instances cannot read each other's payloads.",
      "### Encryption and signatures",
      "When you need encryption directly, use **authenticated encryption**: `AesGcm` (or `ChaCha20Poly1305`) encrypts and produces a tag that detects any modification. The nonce must never repeat with the same key; a random 96-bit nonce per message is the usual approach. To prove data was not tampered with but keep it readable, as in webhook payloads or signed URLs, compute an **HMAC** (`HMACSHA256`) with a shared secret and compare signatures in constant time. For signatures verifiable by others without sharing a secret, use asymmetric algorithms such as ECDSA or RSA.",
      "### Randomness and what to avoid",
      "`System.Random` is fast but predictable, so security-sensitive values such as reset tokens, API keys, session ids and one-time codes must come from `RandomNumberGenerator`. Avoid MD5 and SHA-1 for anything security related, never use ECB mode, and never design your own algorithm or protocol: home-made schemes are routinely broken. Use vetted building blocks and high-level APIs, and get a security review for anything unusual."
    ],
    examples: [
      c`
builder.Services.AddDataProtection()
    .SetApplicationName("shop")
    .PersistKeysToDbContext<ShopDb>();   // shared key ring for all instances (or blob storage + Key Vault)

// Unsubscribe links that cannot be forged and expire after 30 days
public sealed class UnsubscribeLinks(IDataProtectionProvider provider)
{
    private readonly ITimeLimitedDataProtector _protector =
        provider.CreateProtector("Shop.Newsletter.Unsubscribe").ToTimeLimitedDataProtector();

    public string Create(int customerId) =>
        $"https://shop.example/unsubscribe?t={_protector.Protect(customerId.ToString(), TimeSpan.FromDays(30))}";

    public int? Read(string token)
    {
        try { return int.Parse(_protector.Unprotect(token)); }
        catch (CryptographicException) { return null; }    // tampered, expired or another purpose
    }
}
`,
      c`
// Encrypting a customer's tax id before it is stored
static byte[] Encrypt(byte[] key, string plaintext)
{
    byte[] data = Encoding.UTF8.GetBytes(plaintext);
    byte[] nonce = RandomNumberGenerator.GetBytes(AesGcm.NonceByteSizes.MaxSize);   // 12 bytes, NEW every time
    byte[] tag = new byte[AesGcm.TagByteSizes.MaxSize];                             // 16 bytes
    byte[] ciphertext = new byte[data.Length];

    using var aes = new AesGcm(key, tag.Length);
    aes.Encrypt(nonce, data, ciphertext, tag);
    return [.. nonce, .. tag, .. ciphertext];            // store all three together
}

static string Decrypt(byte[] key, byte[] stored)
{
    byte[] plaintext = new byte[stored.Length - 28];
    using var aes = new AesGcm(key, 16);
    aes.Decrypt(stored.AsSpan(0, 12), stored.AsSpan(28), stored.AsSpan(12, 16), plaintext);   // throws if modified
    return Encoding.UTF8.GetString(plaintext);
}
// Reusing a nonce with the same key breaks both confidentiality and integrity.
`,
      c`
// Verifying a payment provider's webhook: header "X-Signature: sha256=<hex>"
app.MapPost("/webhooks/payments", async (HttpRequest request, IConfiguration config) =>
{
    using var reader = new StreamReader(request.Body);
    string body = await reader.ReadToEndAsync();

    byte[] secret = Encoding.UTF8.GetBytes(config["Payments:WebhookSecret"]!);
    byte[] expected = HMACSHA256.HashData(secret, Encoding.UTF8.GetBytes(body));

    string header = request.Headers["X-Signature"].ToString();
    byte[] received = header.StartsWith("sha256=") ? Convert.FromHexString(header[7..]) : [];

    if (!CryptographicOperations.FixedTimeEquals(expected, received))
        return Results.Unauthorized();          // forged or modified payload

    // ...process the event, and reject old timestamps so captured requests cannot be replayed
    return Results.Ok();
});
`,
      c`
// Predictable: Random is not designed for secrets, and its output can be reproduced
string weakToken = new Random().Next().ToString();

// Cryptographically secure (.NET 8+ helpers)
string resetToken = RandomNumberGenerator.GetHexString(64, lowercase: true);   // 256 bits
string otp = RandomNumberGenerator.GetString("0123456789", 6);                 // one-time code

byte[] keyBytes = RandomNumberGenerator.GetBytes(32);
string apiKey = "shop_" + Base64Url.EncodeToString(keyBytes);                 // URL-safe (.NET 9)
// Show the API key once, and store only its SHA-256 hash.
`,
      c`
// Broken or misused: do not do any of these
byte[] md5 = MD5.HashData(Encoding.UTF8.GetBytes(password));    // fast and broken: not for passwords
byte[] sha1 = SHA1.HashData(contract);                           // practical collisions exist
using var aes = Aes.Create();
byte[] ecb = aes.EncryptEcb(data, PaddingMode.PKCS7);           // ECB: identical blocks give identical output
byte[] home = XorWithSecret(data, "s3cret");                     // home-made "encryption"

// Use vetted building blocks instead:
//   passwords      PasswordHasher<T> or Argon2id
//   hashing        SHA256.HashData
//   encryption     the Data Protection API, or AesGcm
//   tamper checks  HMACSHA256
//   signatures     ECDsa or RSA with SHA-256
`
    ]
  },

  'regex': {
    details: [
      "Regular expressions are a compact language for matching text patterns: validating formats, extracting values, searching logs. .NET's regex engine is powerful and, since .NET 7, much faster, but regexes are easy to write in ways that are slow, unreadable or vulnerable when they process untrusted input.",
      "### Source-generated regexes",
      "`[GeneratedRegex]` on a partial method (or, from C# 13, a partial property) makes a source generator emit C# code specialised for that pattern at build time. Compared with `new Regex(...)`, there is no run-time parsing or compilation, startup is faster, it works with trimming and Native AOT, and the generated code is readable, commented and debuggable in the IDE. Prefer it for any pattern known at compile time.",
      "### Catastrophic backtracking",
      "The default engine is a backtracking engine: when a match fails, it goes back and tries other ways to match quantifiers. Patterns with nested or overlapping quantifiers, such as `(a+)+$` or `([a-z]+\\.?)+@`, can make the number of attempts grow exponentially with input length on strings that almost match. An attacker can then send a short string that keeps a CPU core busy for seconds or minutes, a **ReDoS** (regular expression denial of service).",
      "### Defences and alternatives",
      "When patterns run on user input, set a `matchTimeout` (per regex, or a process-wide default) so a runaway match throws `RegexMatchTimeoutException`, or use `RegexOptions.NonBacktracking` (.NET 7), which guarantees time linear in the input length at the cost of a few features such as backreferences and lookarounds. Many checks are clearer and faster without regex at all: `EndsWith`, `Contains`, `char.IsAsciiDigit`, span searching. When you do iterate matches, `EnumerateMatches` and `Count` work on spans and avoid allocating `Match` objects."
    ],
    examples: [
      c`
public static partial class OrderPatterns
{
    // Order references such as ORD-00001042
    [GeneratedRegex(@"^ORD-\d{8}$", RegexOptions.CultureInvariant)]
    public static partial Regex OrderReference();

    // Dutch postcodes such as 1012 AB
    [GeneratedRegex(@"^[1-9]\d{3} ?[A-Z]{2}$", RegexOptions.CultureInvariant)]
    public static partial Regex DutchPostcode();
}

bool valid = OrderPatterns.OrderReference().IsMatch("ORD-00001042");   // true
// The generator emits matching code at build time: no run-time compilation, AOT-friendly,
// and "go to definition" shows commented C# you can step through.
`,
      c`
// Looks harmless, but nested quantifiers make it backtrack exponentially on near-misses
var emailAtExample = new Regex(@"^([a-zA-Z0-9]+\.?)+@example\.com$");

string attack = new string('a', 30) + "!";     // 31 characters, and no '@'
emailAtExample.IsMatch(attack);
// The engine tries every way of splitting the 30 a's into groups before giving up:
// roughly 2^30 attempts. Each extra character doubles the time. One request = one stuck core.
`,
      c`
// Bound the damage on user input...
var bounded = new Regex(@"^([a-zA-Z0-9]+\.?)+@example\.com$",
    RegexOptions.None, matchTimeout: TimeSpan.FromMilliseconds(100));
try
{
    bool ok = bounded.IsMatch(userInput);
}
catch (RegexMatchTimeoutException)
{
    return Results.BadRequest("Invalid email address");
}

// ...or remove the risk: linear time guaranteed (no backreferences or lookarounds)
var linear = new Regex(@"^([a-zA-Z0-9]+\.?)+@example\.com$", RegexOptions.NonBacktracking);
linear.IsMatch(new string('a', 100_000) + "!");    // false, quickly

// A process-wide default timeout for every Regex without its own:
AppContext.SetData("REGEX_DEFAULT_MATCH_TIMEOUT", TimeSpan.FromSeconds(1));
`,
      c`
// Regex where a string method says it more clearly
bool isPdf1 = Regex.IsMatch(fileName, @"\.pdf$", RegexOptions.IgnoreCase);
bool isPdf2 = fileName.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase);

bool digits1 = Regex.IsMatch(houseNumber, @"^\d+$");     // note: \d also matches digits like '٣'
bool digits2 = houseNumber.Length > 0 && houseNumber.All(char.IsAsciiDigit);

string[] fields1 = Regex.Split(line, ";");
string[] fields2 = line.Split(';');
`,
      c`
public static partial class ReviewPatterns
{
    [GeneratedRegex(@"#\w+")]
    public static partial Regex Hashtag();
}

// EnumerateMatches yields ValueMatch structs over the input: no Match or string allocations
int decafMentions = 0;
foreach (ValueMatch m in ReviewPatterns.Hashtag().EnumerateMatches(reviewText))
{
    ReadOnlySpan<char> tag = reviewText.AsSpan(m.Index, m.Length);
    if (tag.Equals("#decaf", StringComparison.OrdinalIgnoreCase)) decafMentions++;
}

int hashtags = ReviewPatterns.Hashtag().Count(reviewText);                 // counts without allocating
bool any = ReviewPatterns.Hashtag().IsMatch(reviewText.AsSpan(0, Math.Min(280, reviewText.Length)));
`
    ]
  }
});
