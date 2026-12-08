DN.deepDive({
  'chain-of-responsibility': {
    details: [
      "Chain of Responsibility passes a request along a chain of handlers. Each handler decides whether to process the request, pass it to the next handler, or both. The sender does not know which handler will act, and handlers do not need to know about each other beyond 'the next one'.",
      "### Structure and flavours",
      "A **Handler** defines the handling method and holds a link to the next handler; **ConcreteHandlers** implement the decision; the **Client** sends requests to the first handler. The pattern comes in two flavours. In the classic form, the first handler able to deal with the request handles it and the chain stops, as in an approval hierarchy where refunds up to 25 EUR are automatic, up to 200 EUR need an agent, and larger ones a manager. In the pipeline form, every handler does its part and then calls the next, which is exactly how ASP.NET Core middleware, `HttpClient` delegating handlers and MediatR behaviors work.",
      "### Benefits",
      "Handlers are small, independent and individually testable, and the chain can be reordered, extended or shortened by configuration without changing the handlers or the client. A supplier import can add a price-validation step for untrusted suppliers and skip it for trusted ones; an approval chain can gain a new tier without touching existing tiers.",
      "### Define the end of the chain",
      "In the classic form, a request that no handler accepts falls off the end, typically returning `null` or doing nothing, which is a silent bug. Always define what happens at the end: a terminal handler that accepts everything (escalate to finance, return 404), an explicit 'unhandled' result, or an exception. ASP.NET Core's pipeline ends in a terminal handler that returns 404 when nothing else responded."
    ],
    examples: [
      c`
public sealed record RefundRequest(int OrderId, decimal Amount, int CustomerOrderCount);
public sealed record ApprovalResult(bool Approved, string By);

// Handler: links to the next one
public abstract class RefundApprover
{
    private RefundApprover? _next;
    public RefundApprover SetNext(RefundApprover next) { _next = next; return next; }

    public ApprovalResult? Handle(RefundRequest request) =>
        CanApprove(request) ? new ApprovalResult(true, Name) : _next?.Handle(request);

    protected abstract string Name { get; }
    protected abstract bool CanApprove(RefundRequest request);
}

// ConcreteHandlers
public sealed class AutoApprover : RefundApprover
{
    protected override string Name => "automatic";
    protected override bool CanApprove(RefundRequest r) => r.Amount <= 25m && r.CustomerOrderCount >= 3;
}
public sealed class SupportAgent : RefundApprover
{
    protected override string Name => "support agent";
    protected override bool CanApprove(RefundRequest r) => r.Amount <= 200m;
}
public sealed class SupportManager : RefundApprover
{
    protected override string Name => "support manager";
    protected override bool CanApprove(RefundRequest r) => r.Amount <= 2000m;
}

// Client
var chain = new AutoApprover();
chain.SetNext(new SupportAgent()).SetNext(new SupportManager());
var result = chain.Handle(new RefundRequest(1042, 150m, CustomerOrderCount: 12));   // approved by "support agent"
`,
      c`
// Flavour 1: the first capable handler stops the chain (the refund approvers above).

// Flavour 2: every handler does its part and calls next: ASP.NET Core middleware
app.Use(async (context, next) =>
{
    context.Response.Headers["X-Request-Id"] = context.TraceIdentifier;   // do a part...
    await next(context);                                                   // ...then pass it on
});

app.UseAuthentication();          // built-in middleware: more handlers in the same chain
app.UseAuthorization();

app.Use(async (context, next) =>
{
    if (context.Request.Path.StartsWithSegments("/api/admin") && !context.User.IsInRole("admin"))
    {
        context.Response.StatusCode = StatusCodes.Status403Forbidden;     // short-circuit:
        return;                                                            // next is never called
    }
    await next(context);
});
`,
      c`
public interface IImportStep
{
    Task<ImportResult> RunAsync(ImportRow row, Func<ImportRow, Task<ImportResult>> next);
}

// Each step is independent; the list decides the order and which steps run
IImportStep[] steps =
[
    new TrimWhitespace(),
    new RejectDuplicates(seenOrderIds),
    new ResolveSkuAliases(catalog),
    new ValidatePrices(priceList),        // leave out for trusted suppliers
];

// Build the chain from the end backwards
Func<ImportRow, Task<ImportResult>> pipeline = row => Task.FromResult(ImportResult.Accepted(row));
for (int i = steps.Length - 1; i >= 0; i--)
{
    IImportStep step = steps[i];
    var next = pipeline;
    pipeline = row => step.RunAsync(row, next);
}

ImportResult result = await pipeline(row);
`,
      c`
// Without a terminal handler, an unhandled request silently falls off the end
ApprovalResult? result = chain.Handle(new RefundRequest(1042, 5000m, 12));   // null: nobody approved, nobody noticed

// Define the end of the chain explicitly
public sealed class EscalateToFinance(ITicketService tickets) : RefundApprover
{
    protected override string Name => "finance (pending)";
    protected override bool CanApprove(RefundRequest r)
    {
        tickets.Open("finance", $"Refund of {r.Amount} EUR on order {r.OrderId} needs approval");
        return true;                     // accepts everything that reaches it
    }
}

chain.SetNext(new SupportAgent()).SetNext(new SupportManager()).SetNext(new EscalateToFinance(tickets));
// ASP.NET Core does the same: when no middleware or endpoint responds, the request ends in a 404.
`
    ]
  },

  'command': {
    details: [
      "The Command pattern turns a request into a standalone object that contains everything needed to perform it: the operation, its parameters and the object that will carry it out. Once an action is an object, it can be stored, queued, logged, retried, sent elsewhere, or reversed.",
      "### Structure",
      "The **Command** interface declares `Execute` and, when undo is needed, `Undo`. A **ConcreteCommand** holds a reference to the **Receiver**, the object that does the real work, plus the parameters of the request. The **Invoker** triggers commands without knowing what they do, and often keeps a history: a toolbar button, a job runner, an undo stack. The **Client** creates commands and hands them to the invoker.",
      "### Commands as data",
      "Representing actions as data enables a family of features: background job queues (enqueue `IssueRefund` and let a worker execute it), audit trails (store every command with who issued it), macros and batch operations, retries with idempotency keys, and undo/redo stacks in editors and admin tools.",
      "### Commands in CQRS and messaging",
      "In CQRS, a command is a message that expresses intent to change state, such as `ChangeShippingAddress`, handled by exactly one handler that may accept or reject it. Commands are named in the imperative, unlike events, which are named in the past tense. When commands cross process boundaries through queues or HTTP, keep them small, serialisable and versionable: identifiers and values only, never live objects, database contexts or delegates."
    ],
    examples: [
      c`
// Command
public interface IPriceCommand
{
    void Execute();
    void Undo();
}

// Receiver: does the real work
public sealed class PriceList
{
    private readonly Dictionary<string, decimal> _prices = new();
    public decimal Get(string sku) => _prices[sku];
    public void Set(string sku, decimal price) => _prices[sku] = price;
}

// ConcreteCommand: holds the receiver and the parameters
public sealed class ChangePrice(PriceList prices, string sku, decimal newPrice) : IPriceCommand
{
    private decimal _previous;
    public void Execute() { _previous = prices.Get(sku); prices.Set(sku, newPrice); }
    public void Undo() => prices.Set(sku, _previous);
}

// Invoker: runs commands and keeps history for the admin screen's undo button
public sealed class PriceEditor
{
    private readonly Stack<IPriceCommand> _history = new();
    public void Run(IPriceCommand command) { command.Execute(); _history.Push(command); }
    public void UndoLast() { if (_history.TryPop(out var command)) command.Undo(); }
}
`,
      c`
// The action as data: it can be queued, retried and audited
public sealed record IssueRefund(Guid CommandId, int OrderId, decimal Amount, string RequestedBy);

// The support tool enqueues it...
await queue.EnqueueAsync(new IssueRefund(Guid.NewGuid(), 1042, 15m, "agent:maria"), ct);

// ...and a worker executes it, safely retryable thanks to the idempotency key
public async Task HandleAsync(IssueRefund command, CancellationToken ct)
{
    await payments.RefundAsync(command.OrderId, command.Amount, idempotencyKey: command.CommandId.ToString(), ct);
    await audit.RecordAsync(
        $"{command.RequestedBy} refunded {command.Amount} EUR on order {command.OrderId}", command, ct);
}
`,
      c`
// CQRS: a command expresses intent to change state; exactly one handler decides
public sealed record ChangeShippingAddress(int OrderId, Address NewAddress);

public sealed class ChangeShippingAddressHandler(IOrderRepository orders)
{
    public async Task<Result> HandleAsync(ChangeShippingAddress command, CancellationToken ct)
    {
        var order = await orders.GetAsync(command.OrderId, ct);
        if (order is null) return Result.NotFound();

        var result = order.ChangeShippingAddress(command.NewAddress);   // rejected once shipped
        await orders.SaveAsync(order, ct);
        return result;
    }
}
// Commands are imperative (ChangeShippingAddress); events are past tense (ShippingAddressChanged).
`,
      c`
// Cannot cross a queue: live objects that do not serialise, or are stale on arrival
public sealed record ShipOrderBad(Order Order, ShopDb Db, Action<string> OnShipped);

// Small, serialisable and versionable: identifiers and values only
public sealed record ShipOrder(Guid CommandId, int OrderId, string Carrier, DateTimeOffset RequestedAt);

string json = JsonSerializer.Serialize(
    new ShipOrder(Guid.NewGuid(), 1042, "standard-post", DateTimeOffset.UtcNow));
// {"CommandId":"...","OrderId":1042,"Carrier":"standard-post","RequestedAt":"2026-12-08T09:00:00+00:00"}
`
    ]
  },

  'interpreter': {
    details: [
      "The Interpreter pattern defines a representation for the grammar of a small language and an interpreter that evaluates sentences in it. Each grammar rule becomes a class, a sentence becomes a tree of those classes, and evaluating the tree interprets the sentence.",
      "### Structure",
      "The **AbstractExpression** declares `Interpret(context)`. **TerminalExpressions** implement the grammar's basic elements (`subtotal >= 50`, `country = \"NL\"`). **NonterminalExpressions** combine other expressions (`and`, `or`, `not`). The **Context** holds the data expressions are evaluated against, such as a cart's subtotal and destination, and the **Client** builds the tree, by hand or from a parser.",
      "### Where it fits",
      "The pattern suits small, stable grammars where business users or configuration need a little expressiveness: promotion eligibility rules, feature-flag targeting conditions, alert rules, search filters, pricing formulas. Storing `subtotal >= 50 and country = \"NL\"` in a database and evaluating it at run time lets marketing change rules without a deployment, within the safety of a language you control.",
      "### Parsing is a separate problem",
      "The interpreter evaluates a tree; turning text into that tree is parsing. For anything beyond trivial syntax, use a parser combinator library such as Sprache, Pidgin or Superpower, or a parser generator such as ANTLR, and keep the interpreter classes for evaluation. Structurally, an interpreter is a Composite whose operation is evaluation, so other operations (describing a rule in plain language, validating it, simplifying it) can walk the same tree."
    ],
    examples: [
      c`
// Context: what expressions are evaluated against
public sealed record PromoContext(decimal Subtotal, string Country, string Tier);

// AbstractExpression
public interface IExpression { bool Interpret(PromoContext context); }

// TerminalExpressions
public sealed record SubtotalAtLeast(decimal Amount) : IExpression
{
    public bool Interpret(PromoContext c) => c.Subtotal >= Amount;
}
public sealed record CountryIs(string Country) : IExpression
{
    public bool Interpret(PromoContext c) => c.Country == Country;
}
public sealed record TierIs(string Tier) : IExpression
{
    public bool Interpret(PromoContext c) => c.Tier == Tier;
}

// NonterminalExpressions: built from other expressions
public sealed record And(IExpression Left, IExpression Right) : IExpression
{
    public bool Interpret(PromoContext c) => Left.Interpret(c) && Right.Interpret(c);
}
public sealed record Or(IExpression Left, IExpression Right) : IExpression
{
    public bool Interpret(PromoContext c) => Left.Interpret(c) || Right.Interpret(c);
}

// Client: builds the tree (here by hand) and evaluates it
IExpression rule = new Or(new And(new SubtotalAtLeast(50m), new CountryIs("NL")), new TierIs("gold"));
bool eligible = rule.Interpret(new PromoContext(62.40m, "NL", "standard"));   // true
`,
      { lang: 'text', src: c`
Marketing writes promotion conditions in a tiny language, stored with each promotion:

  subtotal >= 50 and country = "NL"
  tier = "gold" or subtotal >= 100

Grammar: small and stable, so an interpreter fits
  expression := term ("or" term)*
  term       := comparison ("and" comparison)*
  comparison := "subtotal" ">=" number
              | "country" "=" text
              | "tier" "=" text

A new promotion is a database row, not a deployment, and the language only allows
what the grammar allows: no arbitrary code, no surprises.
` },
      c`
// Parsing with a library (Sprache): text in, IExpression tree out
public static class PromoParser
{
    static readonly Parser<decimal> Number =
        Parse.DecimalInvariant.Select(s => decimal.Parse(s, CultureInfo.InvariantCulture)).Token();

    static readonly Parser<string> Text =
        Parse.CharExcept('"').Many().Text().Contained(Parse.Char('"'), Parse.Char('"')).Token();

    static readonly Parser<IExpression> Comparison =
        (from _ in Parse.String("subtotal").Token() from op in Parse.String(">=").Token() from v in Number
         select (IExpression)new SubtotalAtLeast(v))
        .Or(from _ in Parse.String("country").Token() from op in Parse.Char('=').Token() from v in Text
            select (IExpression)new CountryIs(v))
        .Or(from _ in Parse.String("tier").Token() from op in Parse.Char('=').Token() from v in Text
            select (IExpression)new TierIs(v));

    static readonly Parser<IExpression> Term =
        Parse.ChainOperator(Parse.String("and").Token(), Comparison, (op, left, right) => new And(left, right));

    public static readonly Parser<IExpression> Expression =
        Parse.ChainOperator(Parse.String("or").Token(), Term, (op, left, right) => new Or(left, right));
}

IExpression rule = PromoParser.Expression.End().Parse("subtotal >= 50 and country = \"NL\" or tier = \"gold\"");
// Bigger languages: Pidgin, Superpower or ANTLR for parsing; the interpreter still evaluates.
`,
      c`
// Same shape as Composite: terminals are leaves, And/Or are composites.
// Evaluation is one operation; others can walk the same tree:
static string Describe(IExpression e) => e switch
{
    SubtotalAtLeast s => $"a subtotal of at least {s.Amount:0.00} EUR",
    CountryIs c => $"delivery to {c.Country}",
    TierIs t => $"{t.Tier} customers",
    And a => $"({Describe(a.Left)} and {Describe(a.Right)})",
    Or o => $"({Describe(o.Left)} or {Describe(o.Right)})",
    _ => throw new NotSupportedException(e.GetType().Name)
};

Console.WriteLine(Describe(rule));
// ((a subtotal of at least 50.00 EUR and delivery to NL) or gold customers)
`
    ]
  },

  'iterator': {
    details: [
      "The Iterator pattern provides a way to access the elements of a collection sequentially without exposing its internal representation. Whether the data lives in an array, a ring buffer, a tree, a file or a paged web API, clients traverse it the same way.",
      "### Built into .NET",
      "In .NET the pattern is part of the language and the base library. `IEnumerable<T>` is the **Aggregate**, with `GetEnumerator()`; `IEnumerator<T>` is the **Iterator**, with `MoveNext()` and `Current`; and `foreach` is the client code the compiler generates. Writing an enumerator by hand shows the mechanics, but `yield return` makes the compiler generate the state machine for you, including laziness: elements are produced only when the consumer asks for them.",
      "### Independent traversal and laziness",
      "Each call to `GetEnumerator()` returns a new iterator with its own position, so nested loops over the same list and concurrent readers do not interfere. Lazy iterators let you process data that does not fit in memory, such as a multi-gigabyte export read line by line, and stop early without reading the rest. The flip side is that a lazy sequence re-executes every time it is enumerated, which matters for expensive sources; materialise it with `ToList()` when you need to enumerate it repeatedly.",
      "### Async iterators and LINQ",
      "`IAsyncEnumerable<T>` with `await foreach` is the asynchronous iterator: ideal for paged APIs, database streams, gRPC streams and channels, where each next element may require I/O. LINQ operators such as `Where`, `Select` and `Take` are themselves composable iterators that wrap a source and pull from it one element at a time, which is why LINQ queries are lazy. Since .NET 10, LINQ for `IAsyncEnumerable<T>` ships in the box."
    ],
    examples: [
      c`
// Aggregate: the latest 100 orders shown on the operations dashboard, in a ring buffer
public sealed class RecentOrders : IEnumerable<Order>
{
    private readonly Order?[] _buffer = new Order?[100];
    private int _next, _count;

    public void Add(Order order)
    {
        _buffer[_next] = order;
        _next = (_next + 1) % _buffer.Length;
        _count = Math.Min(_count + 1, _buffer.Length);
    }

    public IEnumerator<Order> GetEnumerator() => new Enumerator(this);
    IEnumerator IEnumerable.GetEnumerator() => GetEnumerator();

    // Iterator: MoveNext and Current, newest order first; the buffer layout stays hidden
    private sealed class Enumerator(RecentOrders source) : IEnumerator<Order>
    {
        private int _index = -1;
        public Order Current { get; private set; } = null!;
        object IEnumerator.Current => Current;

        public bool MoveNext()
        {
            if (++_index >= source._count) return false;
            int position = (source._next - 1 - _index + source._buffer.Length) % source._buffer.Length;
            Current = source._buffer[position]!;
            return true;
        }

        public void Reset() => _index = -1;
        public void Dispose() { }
    }
}

// Client: foreach calls GetEnumerator, MoveNext and Current
foreach (var order in recentOrders) Console.WriteLine(order.Reference);
`,
      c`
// The same iterator with yield return: the compiler generates the enumerator class
public IEnumerator<Order> GetEnumerator()
{
    for (int i = 0; i < _count; i++)
        yield return _buffer[(_next - 1 - i + _buffer.Length) % _buffer.Length]!;
}

// yield also makes lazy sequences trivial: a 2 GB export, read one line at a time
public static IEnumerable<OrderRow> ReadOrders(string path)
{
    foreach (string line in File.ReadLines(path).Skip(1))    // skip the header row
        yield return OrderRow.Parse(line);                    // parsed only when the caller asks
}
`,
      c`
// Every foreach gets its own enumerator with its own position
foreach (var a in order.Lines)
    foreach (var b in order.Lines)                // a second, independent iterator over the same list
        if (string.CompareOrdinal(a.Sku, b.Sku) < 0 && bundles.AreFrequentlyBoughtTogether(a.Sku, b.Sku))
            suggestions.Add((a.Sku, b.Sku));

// A lazy sequence re-runs its source on every enumeration:
var bigOrders = ReadOrders("export.csv").Where(o => o.Total > 500m);
int count = bigOrders.Count();            // reads the whole file
decimal sum = bigOrders.Sum(o => o.Total); // reads it AGAIN; call ToList() once if you need both
`,
      c`
// Async iterator: stream every order from a paged partner API, one page request at a time
public async IAsyncEnumerable<PartnerOrder> GetAllOrdersAsync([EnumeratorCancellation] CancellationToken ct = default)
{
    string? cursor = null;
    do
    {
        var page = await http.GetFromJsonAsync<OrderPage>($"orders?cursor={cursor}", ct);
        foreach (var order in page!.Items)
            yield return order;
        cursor = page.NextCursor;
    } while (cursor is not null);
}

await foreach (var order in partner.GetAllOrdersAsync(ct))
    await importer.ImportAsync(order, ct);

// LINQ operators are composable iterators: nothing runs until enumeration, then one item at a time
var firstBigDutchOrders = ReadOrders("export.csv")
    .Where(o => o.Country == "NL" && o.Total > 500m)
    .Take(10);                             // stops reading the file after the 10th match
`
    ]
  },

  'mediator': {
    details: [
      "The Mediator pattern defines an object that encapsulates how a set of objects interact. Instead of components referring to each other directly, which creates a web of many-to-many dependencies, each one talks only to the mediator, and the mediator coordinates the reactions.",
      "### Structure and the classic example",
      "The **Mediator** interface declares how colleagues report events; the **ConcreteMediator** implements the coordination; **Colleagues** know only the mediator. The textbook example is a form whose fields affect each other: choosing a country reloads the region list, recalculates shipping options and updates the order summary. Without a mediator, the country picker would need references to all of those components; with one, it simply reports 'country changed'.",
      "### The .NET meaning",
      "In .NET application code, 'mediator' usually refers to an in-process request dispatcher such as MediatR or the source-generated Mediator library. An endpoint sends a `ShipOrder` request and the dispatcher locates its handler, so senders and handlers are decoupled and pipeline behaviors can wrap every request. This is a narrower use than the GoF pattern, closer to Command plus a dispatcher, but it shares the idea of routing interactions through a central object.",
      "### The god-object risk",
      "Because all coordination flows through it, a mediator easily accumulates business logic: VAT rules, coupon stacking and stock checks end up inside a form coordinator or a giant handler. Keep the mediator to coordination ('when the country changes, reload regions and shipping') and delegate the rules to domain services that can be understood and tested on their own."
    ],
    examples: [
      c`
// Mediator
public interface ICheckoutForm { void Changed(object sender); }

// Colleagues: know the mediator, never each other
public sealed class CountryPicker(ICheckoutForm form)
{
    public string Country { get; private set; } = "NL";
    public void Select(string country) { Country = country; form.Changed(this); }
}
public sealed class RegionList { public void Load(string country) { /* provinces, states, counties */ } }
public sealed class ShippingOptions
{
    public decimal Cheapest { get; private set; }
    public void Load(string country, decimal weightKg) { /* carriers that deliver there */ }
}
public sealed class OrderSummary
{
    public decimal WeightKg { get; set; }
    public void Recalculate(decimal shipping) { /* totals, VAT */ }
}

// ConcreteMediator: the only place that knows how the parts affect each other
public sealed class CheckoutForm : ICheckoutForm
{
    public CountryPicker Country { get; }
    public RegionList Regions { get; } = new();
    public ShippingOptions Shipping { get; } = new();
    public OrderSummary Summary { get; } = new();

    public CheckoutForm() => Country = new CountryPicker(this);

    public void Changed(object sender)
    {
        if (sender == Country)
        {
            Regions.Load(Country.Country);
            Shipping.Load(Country.Country, Summary.WeightKg);
            Summary.Recalculate(Shipping.Cheapest);
        }
    }
}
`,
      { lang: 'text', src: c`
@* Blazor: the parent component is the mediator between its child components *@
<CountryPicker Value="@country" ValueChanged="OnCountryChanged" />
<RegionSelect Options="@regions" @bind-Value="region" />
<ShippingOptionList Options="@shippingOptions" @bind-Selected="shipping" />
<OrderSummary Cart="@cart" Shipping="@shipping" />

@code {
    private async Task OnCountryChanged(string value)
    {
        country = value;
        regions = await Regions.ForCountryAsync(value);                    // the children never
        shippingOptions = await Shipping.QuoteAsync(value, cart.WeightKg); // reference each other
        shipping = shippingOptions.FirstOrDefault();
    }
}
` },
      c`
// "Mediator" in most .NET codebases: an in-process dispatcher (MediatR, Mediator)
app.MapPost("/api/orders/{id:int}/ship", async (int id, ShipRequest body, ISender sender, CancellationToken ct) =>
{
    ShipResult result = await sender.Send(new ShipOrder(id, body.Carrier), ct);
    return result.Shipped ? Results.Ok(result) : Results.Conflict(result.Reason);
});

// The endpoint knows the ShipOrder message, not the handler, its dependencies,
// or the logging, validation and transaction behaviors wrapped around it.
`,
      c`
// The mediator absorbed the rules: a form coordinator now contains pricing, tax and stock logic
public void Changed(object sender)
{
    if (sender == Country)  { /* 40 lines: VAT per country, free-shipping thresholds... */ }
    if (sender == Coupon)   { /* 60 lines: coupon validation and stacking rules...     */ }
    if (sender == Quantity) { /* 30 lines: stock checks and bulk discounts...          */ }
}

// Better: coordinate only, and delegate every rule to a domain service
public void Changed(object sender)
{
    if (sender == Country) Summary.Recalculate(taxRules.For(Country.Country), shipping.QuoteFor(Country.Country));
    if (sender == Coupon) Summary.ApplyDiscount(couponPolicy.Evaluate(Coupon.Code, cart));
}
`
    ]
  },

  'memento': {
    details: [
      "The Memento pattern captures an object's internal state in a snapshot so it can be restored later, without exposing that state to the rest of the system. It is the mechanism behind undo, draft recovery, 'revert to saved', and rolling back a failed multi-step operation.",
      "### Structure",
      "The **Originator** is the object whose state is saved; it creates mementos and restores itself from them. The **Memento** is the snapshot, treated as opaque by everyone except the originator. The **Caretaker** (an undo stack, a draft store) keeps mementos and decides when to restore one, but never inspects or modifies them. In C#, nesting the memento type inside the originator or giving its members `internal` access keeps it opaque where that matters.",
      "### Records as mementos",
      "Immutable records are excellent mementos: once taken, a snapshot cannot be changed by later edits, copies are cheap, and they serialise trivially, so a cart snapshot can be stored when a customer leaves and restored exactly when they return.",
      "### Costs and combinations",
      "Full snapshots of large objects taken frequently consume a lot of memory. Bound the history length, snapshot every few changes instead of on every keystroke, or store only the differences. Memento pairs naturally with Command: a command records the operation, and a memento records the state needed to reverse it. That matters when an operation is not exactly invertible, such as a percentage price change with rounding, where applying the opposite percentage does not restore the original prices but restoring a snapshot does."
    ],
    examples: [
      c`
// Originator: creates snapshots and restores from them
public sealed class ProductDraft
{
    public string Title { get; set; } = "";
    public string Description { get; set; } = "";
    public decimal Price { get; set; }

    public DraftSnapshot Save() => new(Title, Description, Price, DateTimeOffset.UtcNow);
    public void Restore(DraftSnapshot s) => (Title, Description, Price) = (s.Title, s.Description, s.Price);
}

// Memento: an immutable snapshot
public sealed record DraftSnapshot(string Title, string Description, decimal Price, DateTimeOffset TakenAt);

// Caretaker: stores snapshots and never looks inside them
public sealed class DraftHistory
{
    private readonly Stack<DraftSnapshot> _undo = new();
    public void Checkpoint(ProductDraft draft) => _undo.Push(draft.Save());
    public void Undo(ProductDraft draft) { if (_undo.TryPop(out var snapshot)) draft.Restore(snapshot); }
}
`,
      c`
// Records make ideal mementos: immutable once taken, and trivially serialisable
public sealed record CartSnapshot(IReadOnlyList<CartLine> Lines, string? CouponCode, DateTimeOffset SavedAt);
public sealed record CartLine(string Sku, int Quantity, decimal UnitPrice);

// The customer leaves: store a snapshot (no later edit can change it)
CartSnapshot saved = cart.Save();
await snapshots.StoreAsync(customerId, JsonSerializer.Serialize(saved), ct);

// Two days later they sign in again: restore exactly what they had
string? json = await snapshots.LoadAsync(customerId, ct);
if (json is not null)
    cart.Restore(JsonSerializer.Deserialize<CartSnapshot>(json)!);
`,
      c`
// A full snapshot of a 5 MB document on every keystroke would exhaust memory: bound the history
public sealed class BoundedHistory<T>(int capacity)
{
    private readonly LinkedList<T> _items = new();

    public void Push(T snapshot)
    {
        _items.AddLast(snapshot);
        if (_items.Count > capacity) _items.RemoveFirst();      // forget the oldest
    }

    public bool TryPop([MaybeNullWhen(false)] out T snapshot)
    {
        if (_items.Last is null) { snapshot = default; return false; }
        snapshot = _items.Last.Value;
        _items.RemoveLast();
        return true;
    }
}
// Other options: snapshot every N edits, or store diffs (only the fields that changed).
`,
      c`
// Command records the OPERATION; the memento records the STATE needed to reverse it
public sealed class ApplyBulkPriceChange(PriceList prices, string category, decimal percent) : IUndoableCommand
{
    private PriceListSnapshot? _before;

    public void Execute()
    {
        _before = prices.Save();                 // memento: the exact state before
        prices.Adjust(category, percent);        // the operation, rounding each price to 2 decimals
    }

    public void Undo() => prices.Restore(_before!);
}
// Undoing "+7%" by applying "-7%" does not give the original prices back (18.90 -> 20.22 -> 18.80);
// restoring the snapshot does.
`
    ]
  },

  'observer': {
    details: [
      "The Observer pattern defines a one-to-many dependency: when one object (the subject) changes, all its dependents (observers) are notified automatically. The subject knows only that observers implement a notification interface, so new reactions can be added without changing the subject.",
      "### Structure",
      "The **Subject** maintains a list of observers and offers attach and detach operations; when its state changes it notifies them. **Observers** implement an update method. In a shop, a stock item is a natural subject: when it is restocked, a back-in-stock notifier emails waiting customers, a low-stock alert informs purchasing, and a cache invalidator refreshes product pages, none of which the stock item knows about.",
      "### Built into C#",
      "C# events and delegates are a language-level implementation of the pattern: `event EventHandler<T>` declares the subject side, and `+=` and `-=` attach and detach observers. `IObservable<T>` and `IObserver<T>` model push-based streams, and Rx.NET (System.Reactive) adds LINQ-style composition over them: filtering, throttling, buffering and combining event streams.",
      "### Lifetimes and scale",
      "A subject holds strong references to its observers, so an observer that subscribes to a long-lived subject (a singleton service, a static event) and never unsubscribes stays in memory as long as the subject does, which is the classic .NET event-handler memory leak. Unsubscribe when the observer's lifetime ends, typically in `Dispose`. At larger scales the same idea reappears as **domain events** inside a bounded context, handled after a transaction commits, and as **publish/subscribe messaging** between services through a broker."
    ],
    examples: [
      c`
// Observer
public interface IStockObserver { void StockChanged(StockItem item, int previousOnHand); }

// Subject
public sealed class StockItem(string sku)
{
    private readonly List<IStockObserver> _observers = [];
    public string Sku => sku;
    public int OnHand { get; private set; }

    public void Attach(IStockObserver observer) => _observers.Add(observer);
    public void Detach(IStockObserver observer) => _observers.Remove(observer);

    public void Receive(int quantity)
    {
        int before = OnHand;
        OnHand += quantity;
        foreach (var observer in _observers) observer.StockChanged(this, before);   // notify
    }
}

// ConcreteObservers: the stock item knows none of them
public sealed class BackInStockNotifier(IEmailQueue emails) : IStockObserver
{
    public void StockChanged(StockItem item, int previous)
    {
        if (previous == 0 && item.OnHand > 0) emails.QueueBackInStock(item.Sku);
    }
}
public sealed class LowStockAlert(IPurchasingInbox purchasing) : IStockObserver
{
    public void StockChanged(StockItem item, int previous)
    {
        if (item.OnHand < 10) purchasing.Notify($"{item.Sku}: only {item.OnHand} left");
    }
}
`,
      c`
public sealed record StockChangedEventArgs(string Sku, int Previous, int Current);

// Built into C#: an event is the subject side of Observer
public sealed class StockFeed
{
    public event EventHandler<StockChangedEventArgs>? StockChanged;

    public void Publish(string sku, int previous, int current) =>
        StockChanged?.Invoke(this, new StockChangedEventArgs(sku, previous, current));
}

feed.StockChanged += (_, e) => { if (e.Previous == 0 && e.Current > 0) notifier.Queue(e.Sku); };

// Rx.NET (System.Reactive): compose event streams with LINQ-style operators
using IDisposable subscription = Observable
    .FromEventPattern<StockChangedEventArgs>(feed, nameof(StockFeed.StockChanged))
    .Select(p => p.EventArgs)
    .Where(e => e.Current < 10)
    .GroupBy(e => e.Sku)
    .SelectMany(perSku => perSku.Throttle(TimeSpan.FromMinutes(5)))   // at most one alert per SKU per 5 minutes
    .Subscribe(e => purchasing.Notify($"{e.Sku}: only {e.Current} left"));
`,
      c`
// Leak: a short-lived view model subscribes to a long-lived singleton and never unsubscribes.
// The event's delegate list keeps every ProductPageViewModel alive for the life of the app.
public sealed class LeakyProductPageViewModel
{
    public LeakyProductPageViewModel(StockFeed feed) => feed.StockChanged += OnStockChanged;
    private void OnStockChanged(object? sender, StockChangedEventArgs e) { /* update the stock badge */ }
}

// Fix: unsubscribe when the observer's lifetime ends
public sealed class ProductPageViewModel : IDisposable
{
    private readonly StockFeed _feed;

    public ProductPageViewModel(StockFeed feed)
    {
        _feed = feed;
        _feed.StockChanged += OnStockChanged;
    }

    public void Dispose() => _feed.StockChanged -= OnStockChanged;

    private void OnStockChanged(object? sender, StockChangedEventArgs e) { /* update the stock badge */ }
}
// Blazor components: implement IDisposable and unsubscribe in Dispose.
`,
      c`
// Inside one service: domain events, dispatched to handlers after the transaction commits
public sealed class Order
{
    private readonly List<IDomainEvent> _events = [];
    public IReadOnlyList<IDomainEvent> Events => _events;

    public void Ship(string trackingNumber, DateTimeOffset now)
    {
        Status = OrderStatus.Shipped;
        _events.Add(new OrderShipped(Id, trackingNumber, now));
    }
}

// Across services: publish/subscribe through a message broker
await bus.Publish(new OrderShippedIntegrationEvent(order.Id, order.TrackingNumber!), ct);
// Billing, notifications and analytics subscribe independently; the shipping service knows none of them.
`
    ]
  },

  'state': {
    details: [
      "The State pattern lets an object change its behaviour when its internal state changes, as if it changed class. Each state is represented by its own object that implements the behaviour allowed in that state and decides which state comes next.",
      "### Structure",
      "The **Context** (an `Order`) holds a reference to its current state and delegates state-dependent requests to it. The **State** interface declares the operations (`Pay`, `Ship`, `Cancel`), and each **ConcreteState** implements them for one state: a pending order can be paid or cancelled, a paid order can be shipped or cancelled with a refund, a shipped order can be delivered but no longer cancelled. Transitions happen by the state returning, or setting, the next state.",
      "### Why it helps",
      "Without the pattern, status checks are scattered across services and endpoints (`if (order.Status == \"Paid\" || ...)`), each with slightly different rules, and invalid transitions slip through. With it, every state's rules live in one place, invalid transitions are impossible or explicit errors, and adding a state means adding a class rather than hunting for conditionals.",
      "### Lighter alternatives and persistence",
      "For many workflows a full class per state is more than needed: an enum of states plus a transition table, or a library such as **Stateless**, which declares states, triggers, permitted transitions, guards and entry or exit actions in one readable configuration and can even export a diagram. Whatever the in-memory representation, persist the state as a simple value, an enum or string column, and rebuild the state object when loading; never serialise state objects into the database."
    ],
    examples: [
      c`
// State
public interface IOrderState
{
    string Name { get; }
    IOrderState Pay(Order order);
    IOrderState Ship(Order order, string trackingNumber);
    IOrderState Cancel(Order order);
}

// ConcreteStates: the allowed behaviour and transitions of each state
public sealed class PendingState : IOrderState
{
    public string Name => "Pending";
    public IOrderState Pay(Order o) => new PaidState();
    public IOrderState Ship(Order o, string t) => throw new InvalidOperationException("Cannot ship an unpaid order");
    public IOrderState Cancel(Order o) => new CancelledState();
}

public sealed class PaidState : IOrderState
{
    public string Name => "Paid";
    public IOrderState Pay(Order o) => throw new InvalidOperationException("The order is already paid");
    public IOrderState Ship(Order o, string t) { o.TrackingNumber = t; return new ShippedState(); }
    public IOrderState Cancel(Order o) { o.RefundRequested = true; return new CancelledState(); }
}

public sealed class ShippedState : IOrderState
{
    public string Name => "Shipped";
    public IOrderState Pay(Order o) => throw new InvalidOperationException("The order is already paid");
    public IOrderState Ship(Order o, string t) => throw new InvalidOperationException("The order has already shipped");
    public IOrderState Cancel(Order o) => throw new InvalidOperationException("Shipped orders must be returned, not cancelled");
}

// Context: delegates to the current state
public sealed class Order
{
    private IOrderState _state = new PendingState();
    public string Status => _state.Name;
    public string? TrackingNumber { get; internal set; }
    public bool RefundRequested { get; internal set; }

    public void Pay() => _state = _state.Pay(this);
    public void Ship(string trackingNumber) => _state = _state.Ship(this, trackingNumber);
    public void Cancel() => _state = _state.Cancel(this);
}
`,
      c`
// Before: status checks scattered across the codebase, each slightly different
if (order.Status == "Pending" || order.Status == "Paid") { /* cancel */ }           // CancelEndpoint
if (order.Status != "Shipped" && order.Status != "Delivered") { /* cancel */ }      // SupportTool: lets Cancelled be cancelled again
if (order.Status == "Paid") { /* ship */ }                                           // ShippingJob

// After: the current state object decides, in one place
order.Cancel();
// InvalidOperationException: Shipped orders must be returned, not cancelled
`,
      c`
// Package Stateless: states and triggers as enums, transitions declared in one table
public enum Status { Pending, Paid, Shipped, Delivered, Cancelled }
public enum Trigger { Pay, Ship, Deliver, Cancel }

var machine = new StateMachine<Status, Trigger>(() => order.Status, s => order.Status = s);

machine.Configure(Status.Pending)
    .Permit(Trigger.Pay, Status.Paid)
    .Permit(Trigger.Cancel, Status.Cancelled);

machine.Configure(Status.Paid)
    .Permit(Trigger.Ship, Status.Shipped)
    .Permit(Trigger.Cancel, Status.Cancelled)
    .OnExit(t => { if (t.Trigger == Trigger.Cancel) refunds.Request(order.Id); });

machine.Configure(Status.Shipped)
    .Permit(Trigger.Deliver, Status.Delivered);

machine.Fire(Trigger.Pay);
bool canCancel = machine.CanFire(Trigger.Cancel);    // true while Pending or Paid
// Firing Cancel while Shipped throws InvalidOperationException.
`,
      c`
// Persist a plain value; rebuild the state object when it is needed
public sealed class Order
{
    public OrderStatus Status { get; private set; } = OrderStatus.Pending;   // a varchar column

    private IOrderStatusRules Rules => Status switch
    {
        OrderStatus.Pending => PendingRules.Instance,     // stateless rule objects can be singletons
        OrderStatus.Paid => PaidRules.Instance,
        OrderStatus.Shipped => ShippedRules.Instance,
        OrderStatus.Delivered => DeliveredRules.Instance,
        OrderStatus.Cancelled => CancelledRules.Instance,
        _ => throw new InvalidOperationException($"Unknown status {Status}")
    };

    public void Ship(string trackingNumber) => Status = Rules.Ship(this, trackingNumber);  // returns the next status
}

modelBuilder.Entity<Order>().Property(o => o.Status).HasConversion<string>().HasMaxLength(20);
// The database stores 'Shipped', never a serialised state object.
`
    ]
  },

  'strategy': {
    details: [
      "The Strategy pattern defines a family of interchangeable algorithms, encapsulates each one, and lets the client choose among them at run time. The code that uses an algorithm (the context) depends only on the strategy interface, so new algorithms can be added without modifying it.",
      "### Structure",
      "The **Strategy** interface declares the operation (`Calculate(parcel)`). **ConcreteStrategies** implement variants: a flat rate, weight-based pricing, free shipping above a threshold. The **Context** holds a strategy and delegates to it. Strategies can also be composed, for example 'free above 50 EUR, otherwise weight-based'.",
      "### Replacing conditionals",
      "Strategy replaces `switch` statements or `if` chains that select an algorithm, especially when that selection is repeated or keeps growing. Each new variant becomes a new class (or function) instead of another branch in a method everyone has to edit, which is the Open/Closed Principle in practice. Each strategy can be unit tested in isolation.",
      "### Idiomatic C#",
      "A strategy does not need to be an interface: a `Func<Parcel, decimal>` is a perfectly good strategy when the algorithm is a single function, and the BCL is full of them (`Comparison<T>` for sorting, key selectors for `OrderBy`, `IEqualityComparer<T>`). To choose strategies at run time, register them as keyed services (.NET 8) and resolve by name, inject all implementations and index them in a dictionary by a code, or simply pass the strategy as a method parameter when the caller decides."
    ],
    examples: [
      c`
public sealed record Parcel(decimal WeightKg, decimal OrderValue);

// Strategy
public interface IShippingCostStrategy { decimal Calculate(Parcel parcel); }

// ConcreteStrategies
public sealed class FlatRate(decimal amount) : IShippingCostStrategy
{
    public decimal Calculate(Parcel parcel) => amount;
}
public sealed class WeightBased(decimal perKg, decimal minimum) : IShippingCostStrategy
{
    public decimal Calculate(Parcel parcel) => Math.Max(minimum, parcel.WeightKg * perKg);
}
public sealed class FreeAbove(decimal threshold, IShippingCostStrategy otherwise) : IShippingCostStrategy
{
    public decimal Calculate(Parcel parcel) => parcel.OrderValue >= threshold ? 0m : otherwise.Calculate(parcel);
}

// Context
public sealed class ShippingQuote(IShippingCostStrategy strategy)
{
    public decimal For(Parcel parcel) => Math.Round(strategy.Calculate(parcel), 2);
}

var quote = new ShippingQuote(new FreeAbove(50m, new WeightBased(perKg: 1.20m, minimum: 4.95m)));
Console.WriteLine(quote.For(new Parcel(WeightKg: 6m, OrderValue: 32m)));   // 7.20
Console.WriteLine(quote.For(new Parcel(WeightKg: 6m, OrderValue: 64m)));   // 0
`,
      c`
// Before: every new pricing scheme adds another branch to this method
decimal Shipping(Parcel p, string scheme) => scheme switch
{
    "flat" => 4.95m,
    "weight" => Math.Max(4.95m, p.WeightKg * 1.20m),
    "free-over-50" => p.OrderValue >= 50m ? 0m : Math.Max(4.95m, p.WeightKg * 1.20m),
    "black-friday" => 0m,
    _ => throw new ArgumentOutOfRangeException(nameof(scheme))
};

// After: each scheme is a strategy. Black Friday is one new object, and this method never changes:
IShippingCostStrategy blackFriday = new FlatRate(0m);
`,
      c`
// A strategy can be just a delegate
public sealed class ShippingQuote(Func<Parcel, decimal> calculate)
{
    public decimal For(Parcel parcel) => Math.Round(calculate(parcel), 2);
}

var standard = new ShippingQuote(p => Math.Max(4.95m, p.WeightKg * 1.20m));
var blackFriday = new ShippingQuote(_ => 0m);

// The BCL uses delegate strategies everywhere
orders.Sort((a, b) => b.Total.CompareTo(a.Total));                      // Comparison<T>
var byCustomer = orders.OrderBy(o => o.CustomerName, StringComparer.CurrentCulture);
`,
      c`
// Keyed services (.NET 8): choose a strategy by name at run time
builder.Services.AddKeyedSingleton<IShippingCostStrategy>("standard", new WeightBased(1.20m, 4.95m));
builder.Services.AddKeyedSingleton<IShippingCostStrategy>("express", new WeightBased(2.50m, 9.95m));
builder.Services.AddKeyedSingleton<IShippingCostStrategy>("pickup", new FlatRate(0m));

app.MapGet("/api/shipping/{method}", (string method, decimal weightKg, decimal orderValue, IServiceProvider sp) =>
    sp.GetKeyedService<IShippingCostStrategy>(method) is { } strategy
        ? Results.Ok(strategy.Calculate(new Parcel(weightKg, orderValue)))
        : Results.NotFound($"Unknown shipping method '{method}'"));

// Alternatives: inject IEnumerable<IShippingMethod> and index it by each method's Code,
// or pass the strategy as a parameter when the caller makes the choice.
`
    ]
  },

  'template-method': {
    details: [
      "The Template Method pattern defines the skeleton of an algorithm in a base class method and lets subclasses fill in specific steps without changing the overall structure. The sequence is fixed and shared; only the steps vary.",
      "### Structure",
      "The **AbstractClass** contains the template method, which calls a series of steps in order. Steps are either abstract (every subclass must implement them) or virtual with a default. **ConcreteClasses** implement the steps. A supplier price-feed import is a typical example: parse the feed, validate rows, save them, notify, log, in that order for every supplier, while parsing and saving differ between CSV, XML and API suppliers.",
      "### Hooks",
      "**Hooks** are virtual steps with default behaviour, often doing nothing, that subclasses may override to extend the algorithm at specific points: post a message when rows were rejected, add a supplier-specific validation rule on top of the default. They give controlled extension points without exposing the whole algorithm.",
      "### Inheritance versus composition",
      "Template Method relies on inheritance, with its usual costs: the base class and subclasses are tightly coupled, and combining variations (CSV parsing with strict validation, XML with lenient validation) multiplies subclasses. Strategy achieves the same flexibility through composition by injecting the varying steps as objects. When you do use Template Method, keep the template method non-virtual (C#'s default) and make the class abstract, and keep the steps `protected`, so subclasses cannot reorder or skip parts of the sequence and callers cannot run steps on their own."
    ],
    examples: [
      c`
// AbstractClass: the template method fixes the sequence; the steps vary
public abstract class SupplierFeedImport(ILogger logger)
{
    public async Task<ImportSummary> RunAsync(Stream feed, CancellationToken ct)    // the template method
    {
        IReadOnlyList<SupplierRow> rows = await ParseAsync(feed, ct);              // abstract step
        var valid = rows.Where(Validate).ToList();                                  // virtual step
        await SaveAsync(valid, ct);                                                 // abstract step
        await OnCompletedAsync(valid.Count, rows.Count - valid.Count, ct);          // hook

        logger.LogInformation("Imported {Valid} of {Total} rows", valid.Count, rows.Count);
        return new ImportSummary(valid.Count, rows.Count - valid.Count);
    }

    protected abstract Task<IReadOnlyList<SupplierRow>> ParseAsync(Stream feed, CancellationToken ct);
    protected abstract Task SaveAsync(IReadOnlyList<SupplierRow> rows, CancellationToken ct);
    protected virtual bool Validate(SupplierRow row) => row.Price > 0 && row.Sku.Length > 0;
    protected virtual Task OnCompletedAsync(int imported, int rejected, CancellationToken ct) => Task.CompletedTask;
}

// ConcreteClasses implement the steps for each supplier's format
public sealed class CsvSupplierImport(ILogger<CsvSupplierImport> logger, ShopDb db) : SupplierFeedImport(logger)
{
    protected override Task<IReadOnlyList<SupplierRow>> ParseAsync(Stream feed, CancellationToken ct) => CsvRows.ReadAsync(feed, ct);
    protected override Task SaveAsync(IReadOnlyList<SupplierRow> rows, CancellationToken ct) => db.UpsertPricesAsync(rows, ct);
}
`,
      c`
public sealed class BeanSupplierImport(ILogger<BeanSupplierImport> logger, ShopDb db, IPurchasingInbox inbox)
    : SupplierFeedImport(logger)
{
    protected override Task<IReadOnlyList<SupplierRow>> ParseAsync(Stream feed, CancellationToken ct) => CsvRows.ReadAsync(feed, ct);
    protected override Task SaveAsync(IReadOnlyList<SupplierRow> rows, CancellationToken ct) => db.UpsertPricesAsync(rows, ct);

    // Hook with an empty default: this supplier wants to hear about rejected rows
    protected override Task OnCompletedAsync(int imported, int rejected, CancellationToken ct) =>
        rejected > 0 ? inbox.NotifyAsync($"Bean feed: {rejected} rows rejected", ct) : Task.CompletedTask;

    // Hook with a default, extended: discontinued items arrive with price 0 and are still valid
    protected override bool Validate(SupplierRow row) => base.Validate(row) || row.Discontinued;
}
`,
      c`
// The same flexibility through composition: the varying steps are injected, not overridden
public sealed class SupplierFeedImporter(IFeedParser parser, IRowValidator validator, IPriceWriter writer)
{
    public async Task<ImportSummary> RunAsync(Stream feed, CancellationToken ct)
    {
        var rows = await parser.ParseAsync(feed, ct);
        var valid = rows.Where(validator.IsValid).ToList();
        await writer.SaveAsync(valid, ct);
        return new ImportSummary(valid.Count, rows.Count - valid.Count);
    }
}

// Parts combine freely without a subclass per combination, and each is tested on its own:
var beans = new SupplierFeedImporter(new CsvFeedParser(), new LenientValidator(), new UpsertWriter(db));
var machines = new SupplierFeedImporter(new XmlFeedParser(), new StrictValidator(), new ReplaceWriter(db));
`,
      c`
public abstract class SupplierFeedImport
{
    // Not virtual (the C# default): subclasses cannot reorder the sequence or skip
    // validation, saving or logging
    public async Task<ImportSummary> RunAsync(Stream feed, CancellationToken ct) { /* fixed sequence */ }

    // Steps are protected: subclasses implement them, callers cannot run them out of order
    protected abstract Task<IReadOnlyList<SupplierRow>> ParseAsync(Stream feed, CancellationToken ct);
    protected abstract Task SaveAsync(IReadOnlyList<SupplierRow> rows, CancellationToken ct);
}

// Marking RunAsync "virtual" would let a subclass override it and silently drop validation.
`
    ]
  },

  'visitor': {
    details: [
      "The Visitor pattern lets you add new operations to a set of classes without modifying them, by moving each operation into a separate visitor object. It relies on **double dispatch**: `item.Accept(visitor)` dispatches on the element's run-time type, which then calls `visitor.Visit(this)`, selecting the overload for that exact element type.",
      "### Structure",
      "The **Visitor** interface declares one `Visit` method per element type. Each **ConcreteVisitor** implements one operation across all element types: calculating VAT, computing shipping weight, exporting to HTML. **Elements** implement `Accept(visitor)` by calling the matching `Visit`. The **ObjectStructure** is the collection or tree of elements the visitor walks, such as an order's items or a document's nodes.",
      "### The trade-off",
      "Visitor makes one kind of change easy and the other hard. Adding a new operation means writing one new visitor class without touching the elements. Adding a new element type means adding a `Visit` method to the visitor interface and implementing it in every existing visitor. The pattern therefore fits stable element hierarchies with a growing set of operations; compilers, document models and expression trees are classic examples.",
      "### Visitor in modern C#",
      "For a small, closed set of types, pattern matching with a switch expression often replaces Visitor: one method per operation, no `Accept` plumbing. The trade-off is that the compiler does not flag a new record type missing from the switch, which a visitor interface would, so cover every type with tests. The best-known .NET visitors are `ExpressionVisitor`, which LINQ providers such as EF Core use to analyse and rewrite expression trees, and Roslyn's `CSharpSyntaxWalker` and `CSharpSyntaxRewriter`, the basis of analyzers and code fixes."
    ],
    examples: [
      c`
// Visitor: one Visit method per element type
public interface IOrderItemVisitor<out T>
{
    T Visit(PhysicalItem item);
    T Visit(DigitalItem item);
    T Visit(GiftCard item);
}

// Elements: Accept calls the matching Visit (double dispatch)
public abstract record OrderItem(string Sku, decimal Price)
{
    public abstract T Accept<T>(IOrderItemVisitor<T> visitor);
}
public sealed record PhysicalItem(string Sku, decimal Price, decimal WeightKg) : OrderItem(Sku, Price)
{
    public override T Accept<T>(IOrderItemVisitor<T> visitor) => visitor.Visit(this);
}
public sealed record DigitalItem(string Sku, decimal Price, string DownloadUrl) : OrderItem(Sku, Price)
{
    public override T Accept<T>(IOrderItemVisitor<T> visitor) => visitor.Visit(this);
}
public sealed record GiftCard(string Sku, decimal Price, string RecipientEmail) : OrderItem(Sku, Price)
{
    public override T Accept<T>(IOrderItemVisitor<T> visitor) => visitor.Visit(this);
}

// ConcreteVisitor: one operation across every element type
public sealed class VatCalculator(decimal rate) : IOrderItemVisitor<decimal>
{
    public decimal Visit(PhysicalItem item) => Math.Round(item.Price * rate, 2);
    public decimal Visit(DigitalItem item) => Math.Round(item.Price * rate, 2);
    public decimal Visit(GiftCard item) => 0m;      // VAT is charged when the card is redeemed
}

// ObjectStructure: the order's items
decimal vat = order.Items.Sum(item => item.Accept(new VatCalculator(0.21m)));
`,
      c`
// A new OPERATION: one new class, and the item types do not change
public sealed class ShippingWeight : IOrderItemVisitor<decimal>
{
    public decimal Visit(PhysicalItem item) => item.WeightKg;
    public decimal Visit(DigitalItem item) => 0m;
    public decimal Visit(GiftCard item) => 0.02m;    // a printed card in an envelope
}
decimal weightKg = order.Items.Sum(item => item.Accept(new ShippingWeight()));

// A new ELEMENT type: the visitor interface gains a method, so EVERY visitor must change
public sealed record Subscription(string Sku, decimal Price, int Months) : OrderItem(Sku, Price)
{
    public override T Accept<T>(IOrderItemVisitor<T> visitor) => visitor.Visit(this);
}
// interface IOrderItemVisitor<out T> { ... T Visit(Subscription item); }
// VatCalculator, ShippingWeight and every other visitor stop compiling until updated.
`,
      c`
// For a small, closed set of types, one switch per operation is usually clearer
static decimal ShippingWeightOf(OrderItem item) => item switch
{
    PhysicalItem physical => physical.WeightKg,
    DigitalItem => 0m,
    GiftCard => 0.02m,
    _ => throw new NotSupportedException($"No shipping weight rule for {item.GetType().Name}")
};
// No Accept methods and no visitor interfaces. The trade-off: the compiler does not report a new
// record type missing from this switch (a visitor interface would), so keep a test covering every type.
`,
      c`
// ExpressionVisitor: rewrite LINQ expression trees, here making string equality case-insensitive
public sealed class CaseInsensitiveEquality : ExpressionVisitor
{
    private static readonly MethodInfo ToUpper = typeof(string).GetMethod(nameof(string.ToUpper), Type.EmptyTypes)!;

    protected override Expression VisitBinary(BinaryExpression node)
    {
        if (node.NodeType == ExpressionType.Equal && node.Left.Type == typeof(string))
            return Expression.Equal(
                Expression.Call(Visit(node.Left), ToUpper),
                Expression.Call(Visit(node.Right), ToUpper));
        return base.VisitBinary(node);
    }
}

// Roslyn: a syntax walker visits every node of a C# file, here to find blocking .Result and .Wait calls
public sealed class BlockingCallFinder : CSharpSyntaxWalker
{
    public List<Location> Found { get; } = [];

    public override void VisitMemberAccessExpression(MemberAccessExpressionSyntax node)
    {
        if (node.Name.Identifier.Text is "Result" or "Wait") Found.Add(node.GetLocation());
        base.VisitMemberAccessExpression(node);
    }
}
`
    ]
  }
});
