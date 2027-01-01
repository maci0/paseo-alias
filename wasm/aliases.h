#include "json.h"

enum { MAX_NAMES = 256, MAX_DEPTH = 4 };
typedef struct {
    Str name, text;
} Alias;
static Alias aliases[MAX_NAMES];
static size_t total;
static Buf error, scratch[2], summary;

static size_t whitespace(Str s) {
    if (!s.n)
        return 0;
    unsigned c = (unsigned char)s.p[0];
    if (c < 128)
        return c == ' ' || (c >= 9 && c <= 13);
    uint32_t cp = 0;
    size_t n = rune(s, &cp);
    return cp == 160 || cp == 0x1680 || (cp >= 0x2000 && cp <= 0x200a) || cp == 0x2028 ||
                   cp == 0x2029 || cp == 0x202f || cp == 0x205f || cp == 0x3000 || cp == 0xfeff
               ? n
               : 0;
}
static Str left(Str s) {
    size_t n;
    while ((n = whitespace(s)))
        s = skip(s, n);
    return s;
}
static Str trim(Str s) {
    s = left(s);
    while (s.n) {
        size_t i = s.n - 1;
        while (i && ((unsigned char)s.p[i] & 192) == 128)
            i--;
        if (!whitespace(skip(s, i)))
            break;
        s.n = i;
    }
    return s;
}
static Str pop(Str *s) {
    Str part = *s;
    size_t i = 0;
    while (i < s->n && !whitespace(skip(*s, i)))
        i++;
    *s = left(skip(*s, i));
    part.n = i;
    return part;
}
static Str preview(Str s) {
    reset(&summary);
    size_t prefix = 0;
    for (unsigned i = 0; s.n; i++) {
        if (i == 60) {
            summary.n = prefix;
            PUT(&summary, "…");
            break;
        }
        if (i == 59)
            prefix = summary.n;
        if (whitespace(s)) {
            byte(&summary, ' ');
            s = left(s);
        } else {
            uint32_t cp;
            size_t n = rune(s, &cp);
            if (!n)
                break;
            append(&summary, (Str){s.p, n});
            s = skip(s, n);
        }
    }
    return view(&summary);
}
static bool fail(Str msg) {
    assign(&error, msg);
    return false;
}
static bool problem(Str prefix, Str value, Str suffix) {
    reset(&error);
    append(&error, prefix);
    append(&error, value);
    append(&error, suffix);
    if (error.failed)
        fail(S("Message too long."));
    return false;
}
static bool valid_name(Str name) {
    if (!name.n || IS(name, "alias"))
        return false;
    for (size_t i = 0; i < name.n; i++) {
        char c = name.p[i];
        if (c >= 'a' && c <= 'z')
            continue;
        if (!i || (c != '-' && (c < '0' || c > '9')))
            return false;
    }
    return true;
}
static bool validate(Str name) {
    if (IS(name, "alias"))
        return fail(S("/alias cannot be aliased."));
    return valid_name(name) || problem(S("\""), name,
                                       S("\" is not a valid name: use lowercase letters, digits or "
                                         "-, starting with a letter."));
}
static bool load_map(unsigned obj) {
    total = 0;
    if (!obj)
        return true;
    if (nodes[obj].kind != '{')
        return fail(S("Invalid aliases."));
    for (unsigned i = obj + 1; i < nodes[obj].next; i = nodes[i].next) {
        if (total == MAX_NAMES)
            return fail(S("Too many aliases (maximum 256)."));
        if (nodes[i].kind != '"')
            return fail(S("Invalid alias text."));
        size_t j = total++;
        while (j && compare(aliases[j - 1].name, nodes[i].key) > 0) {
            aliases[j] = aliases[j - 1];
            j--;
        }
        aliases[j] = (Alias){nodes[i].key, nodes[i].value};
    }
    return true;
}
static const Alias *lookup(Str name) {
    for (size_t i = 0; i < total; i++)
        if (equal(name, aliases[i].name))
            return &aliases[i];
    return NULL;
}
typedef enum { LIST, ADD, REMOVE, INVALID } Verb;
typedef struct {
    Verb verb;
    Str name, text;
} Change;
static Change command(Str args) {
    args = trim(args);
    Str verb = pop(&args), name = pop(&args);
    if (starts(name, S("/")))
        name = skip(name, 1);
    if (!verb.n || IS(verb, "list"))
        return (Change){.verb = LIST};
    if (IS(verb, "add") || IS(verb, "set")) {
        if (!name.n || !args.n)
            fail(S("Usage: /alias add <name> <text>"));
        else if (validate(name))
            return (Change){ADD, name, args};
    } else if (IS(verb, "remove") || IS(verb, "rm") || IS(verb, "delete")) {
        if (name.n)
            return (Change){REMOVE, name, S("")};
        fail(S("Usage: /alias remove <name>"));
    } else
        problem(S("Unknown /alias verb \""), verb,
                S("\". Use add <name> <text>, remove <name> or list."));
    return (Change){.verb = INVALID};
}
static bool unknown(Str name) { return problem(S("Unknown alias \"/"), name, S("\".")); }

// Alternate buffers so a nested command can use the previous remainder verbatim.
static bool expand(Str name, Str args, Str *result) {
    Str target = name;
    for (unsigned depth = 0; depth < MAX_DEPTH; depth++) {
        const Alias *a = lookup(target);
        if (!a)
            return unknown(target);
        Buf *b = &scratch[depth % 2];
        reset(b);
        Str rest = a->text;
        bool replaced = false;
        size_t i = 0;
        while (i + 6 <= rest.n && !b->failed) {
            if (rest.p[i] != '{' || !starts(skip(rest, i), S("{args}"))) {
                i++;
                continue;
            }
            append(b, (Str){rest.p, i});
            append(b, args);
            rest = skip(rest, i + 6);
            i = 0;
            replaced = true;
        }
        append(b, rest);
        if (!replaced && args.n) {
            if (rest.n)
                byte(b, ' ');
            append(b, args);
        }
        if (b->failed)
            return fail(S("Expansion exceeds 524288 bytes (512 KiB)."));
        Str text = view(b), clean = trim(text);
        if (!clean.n)
            return problem(S("/"), name, S(" needs arguments: its text is empty without them."));
        *result = replaced ? clean : text;
        if (clean.p[0] != '/')
            return true;
        target = skip(pop(&clean), 1);
        if (!target.n || !lookup(target))
            return true;
        args = clean;
    }
    return problem(S("/"), name, S(" nests more than 4 aliases deep; check for a cycle."));
}
static bool draft(Str text, Str *result) {
    text = trim(text);
    if (!starts(text, S("/")))
        return false;
    Str name = skip(pop(&text), 1);
    return lookup(name) && expand(name, text, result);
}

#include "lower.h"
// Match a lower-cased substring without allocating one copy per row.
static uint32_t lower(uint32_t c) {
    if (c < 128)
        return c >= 'A' && c <= 'Z' ? c + 32 : c;
    size_t lo = 0, hi = sizeof mappings / sizeof mappings[0];
    while (lo < hi) {
        size_t mid = lo + (hi - lo) / 2;
        if (c < mappings[mid].start)
            hi = mid;
        else if (c > mappings[mid].end)
            lo = mid + 1;
        else
            return (c - mappings[mid].start) % mappings[mid].step ? c : c + mappings[mid].delta;
    }
    return c;
}
// Only capital sigma needs to inspect the nearest non-ignorable scalars.
static bool adjacent_cased(Str s, bool backwards) {
    while (s.n) {
        size_t i = 0;
        if (backwards) {
            i = s.n - 1;
            while (i && ((unsigned char)s.p[i] & 192) == 128)
                i--;
        }
        uint32_t c;
        size_t width = rune(skip(s, i), &c);
        if (!width)
            break;
        size_t lo = 0, hi = sizeof case_runs / sizeof case_runs[0];
        while (lo + 1 < hi) {
            size_t mid = lo + (hi - lo) / 2;
            if ((case_runs[mid] >> 2) <= c)
                lo = mid;
            else
                hi = mid;
        }
        unsigned kind = case_runs[lo] & 3;
        if (kind != 2)
            return kind == 1;
        if (backwards)
            s.n = i;
        else
            s = skip(s, width);
    }
    return false;
}
// Folding yields at most one code point per input byte, including U+0130.
static uint32_t folded[LIMIT], needle[LIMIT];
static size_t fold(Str s, uint32_t *dst) {
    Str original = s;
    size_t n = 0;
    while (s.n) {
        uint32_t c;
        size_t width = rune(s, &c);
        if (!width)
            break;
        bool final_sigma = c == 0x3a3 &&
                           adjacent_cased((Str){original.p, original.n - s.n}, true) &&
                           !adjacent_cased(skip(s, width), false);
        dst[n++] = final_sigma ? 0x3c2 : lower(c);
        if (c == 304)
            dst[n++] = 775;
        s = skip(s, width);
    }
    return n;
}
static size_t match_len;
static uint32_t prefix[LIMIT];
static void search(Str query) {
    match_len = fold(trim(query), needle);
    for (size_t i = 1, j = 0; i < match_len; i++) {
        while (j && needle[j] != needle[i])
            j = prefix[j - 1];
        if (needle[j] == needle[i])
            j++;
        prefix[i] = j;
    }
}
static bool contains(Str s, bool slash) {
    size_t n = fold(s, folded), j = slash && needle[0] == '/';
    if (j == match_len)
        return true;
    for (size_t i = 0; i < n; i++) {
        while (j && needle[j] != folded[i])
            j = prefix[j - 1];
        if (needle[j] == folded[i] && ++j == match_len)
            return true;
    }
    return false;
}
static bool matches(Alias a) {
    return !match_len || contains(a.name, true) || contains(a.text, false);
}
