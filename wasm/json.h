// Length-delimited UTF-8, including embedded zeroes. All slices borrow the
// current request or a fixed buffer. Only explicitly copied drafts survive it.
#include <stdbool.h>
#include <stdint.h>
#include <stddef.h>

enum { LIMIT = 512 * 1024, NODES = 4096 };
typedef struct {
    const char *p;
    size_t n;
} Str;
#define S(s) ((Str){s, sizeof(s) - 1})
#define IS(v, s) equal(v, S(s))
#define PUT(b, s) append(b, S(s))
typedef struct {
    char data[LIMIT];
    size_t n;
    bool failed;
} Buf;
static char input[LIMIT];
static Buf out;

static Str view(const Buf *b) { return (Str){b->data, b->n}; }
static Str skip(Str s, size_t n) {
    if (n >= s.n)
        return S("");
    return (Str){s.p + n, s.n - n};
}
static int compare(Str a, Str b) {
    for (size_t i = 0; i < a.n && i < b.n; i++)
        if (a.p[i] != b.p[i])
            return (unsigned char)a.p[i] - (unsigned char)b.p[i];
    return (a.n > b.n) - (a.n < b.n);
}
static bool equal(Str a, Str b) { return a.n == b.n && compare(a, b) == 0; }
static bool starts(Str a, Str b) { return a.n >= b.n && equal((Str){a.p, b.n}, b); }
static void reset(Buf *b) {
    b->failed = false;
    b->n = 0;
}
static void append(Buf *b, Str s) {
    if (s.n > LIMIT - b->n) {
        b->failed = true;
        return;
    }
    if (s.n)
        __builtin_memcpy(b->data + b->n, s.p, s.n);
    b->n += s.n;
}
static void assign(Buf *b, Str s) {
    reset(b);
    append(b, s);
}
static void byte(Buf *b, char c) {
    if (b->n < LIMIT)
        b->data[b->n++] = c;
    else
        b->failed = true;
}
static void quote(Buf *b, Str s) {
    static const char hex[] = "0123456789abcdef";
    byte(b, '"');
    size_t begin = 0;
    for (size_t i = 0; i < s.n; i++) {
        unsigned char c = s.p[i];
        if (c >= 32 && c != '"' && c != '\\')
            continue;
        append(b, (Str){s.p + begin, i - begin});
        if (c < 32) {
            PUT(b, "\\u00");
            byte(b, hex[c >> 4]);
            byte(b, hex[c & 15]);
        } else {
            byte(b, '\\');
            byte(b, (char)c);
        }
        begin = i + 1;
    }
    append(b, skip(s, begin));
    byte(b, '"');
}
#define O(s) PUT(&out, s)
#define Q(s) quote(&out, s)

// Returns the byte count, or zero for malformed UTF-8 or an incomplete scalar.
static size_t rune(Str s, uint32_t *code) {
    if (!s.n)
        return 0;
    unsigned c = (unsigned char)s.p[0];
    if (c < 128) {
        *code = c;
        return 1;
    }
    if (c < 194 || c > 244)
        return 0;
    size_t n = c < 224 ? 2 : c < 240 ? 3 : 4;
    if (s.n < n)
        return 0;
    c &= 127u >> n;
    for (size_t i = 1; i < n; i++) {
        unsigned t = (unsigned char)s.p[i];
        if ((t & 192) != 128)
            return 0;
        c = (c << 6) | (t & 63);
    }
    if ((n == 3 && c < 2048) || (n == 4 && c < 65536) || (c >= 0xd800 && c <= 0xdfff) ||
        c > 0x10ffff)
        return 0;
    *code = c;
    return n;
}

typedef struct {
    Str key, value;
    unsigned next;
    char kind;
} Node;
static Node nodes[NODES];
static unsigned count;
static size_t pos, end;
static unsigned get(unsigned obj, Str key) {
    for (unsigned i = obj + 1; i < nodes[obj].next; i = nodes[i].next)
        if (equal(nodes[i].key, key))
            return i;
    return 0;
}
#define GET(obj, k) get(obj, S(k))
#define VAL(obj, k) nodes[GET(obj, k)].value
static char peek(void) { return pos < end ? input[pos] : 0; }
static bool take(char c) {
    if (peek() != c)
        return false;
    pos++;
    return true;
}
static void space(void) {
    while (take(' ') || take('\n') || take('\r') || take('\t')) {
    }
}
static bool word(Str s) {
    if (!starts((Str){input + pos, end - pos}, s))
        return false;
    pos += s.n;
    return true;
}
static bool hex4(uint32_t *v) {
    *v = 0;
    for (unsigned i = 0; i < 4; i++) {
        char c = peek();
        if (c >= '0' && c <= '9')
            *v = *v * 16 + (c - '0');
        else if (c >= 'a' && c <= 'f')
            *v = *v * 16 + (c - 'a' + 10);
        else if (c >= 'A' && c <= 'F')
            *v = *v * 16 + (c - 'A' + 10);
        else
            return false;
        pos++;
    }
    return true;
}
// The caller supplies room for one validated scalar (four bytes).
static size_t utf8(char *dest, uint32_t cp) {
    size_t w = 0;
    if (cp < 128)
        dest[w++] = (char)cp;
    else {
        if (cp < 2048)
            dest[w++] = (char)(192 | (cp >> 6));
        else {
            if (cp < 65536)
                dest[w++] = (char)(224 | (cp >> 12));
            else {
                dest[w++] = (char)(240 | (cp >> 18));
                dest[w++] = (char)(128 | ((cp >> 12) & 63));
            }
            dest[w++] = (char)(128 | ((cp >> 6) & 63));
        }
        dest[w++] = (char)(128 | (cp & 63));
    }
    return w;
}
// Decode in place. Each escape consumes at least as many bytes as it emits.
static bool string(Str *s) {
    if (!take('"'))
        return false;
    size_t start = pos, w = pos;
    while (pos < end) {
        unsigned char c = input[pos++];
        if (c == '"') {
            *s = (Str){input + start, w - start};
            return true;
        }
        if (c < 32)
            return false;
        if (c >= 128) {
            uint32_t cp;
            size_t n = rune((Str){input + pos - 1, end - pos + 1}, &cp);
            if (!n)
                return false;
            pos--;
            while (n--)
                input[w++] = input[pos++];
        } else if (c != '\\')
            input[w++] = (char)c;
        else if (take('u')) {
            uint32_t cp, low;
            if (!hex4(&cp))
                return false;
            if (cp >= 0xd800 && cp < 0xdc00) {
                if (!word(S("\\u")) || !hex4(&low) || low < 0xdc00 || low > 0xdfff)
                    return false;
                cp = 65536 + ((cp - 0xd800) << 10) + (low - 0xdc00);
            } else if (cp >= 0xdc00 && cp <= 0xdfff)
                return false;
            w += utf8(input + w, cp);
        } else {
            static const char escapes[] = "\"\\/bfnrt", decoded[] = "\"\\/\b\f\n\r\t";
            unsigned i = 0;
            while (i < sizeof escapes - 1 && escapes[i] != peek())
                i++;
            if (i == sizeof escapes - 1)
                return false;
            pos++;
            input[w++] = decoded[i];
        }
    }
    return false;
}
static bool digits(void) {
    size_t first = pos;
    while (peek() >= '0' && peek() <= '9')
        pos++;
    return pos > first;
}
static bool parse(Str key, unsigned depth) {
    if (depth > 12 || count + 1 >= NODES)
        return false;
    unsigned idx = ++count;
    Node *node = &nodes[idx];
    space();
    *node = (Node){.kind = peek(), .key = key, .value = S("")};
    if (node->kind == '"') {
        if (!string(&node->value))
            return false;
    } else if (node->kind == '{' || node->kind == '[') {
        bool object = input[pos++] == '{';
        char close = object ? '}' : ']';
        space();
        if (!take(close)) {
            do {
                Str field = S("");
                space();
                if (object) {
                    if (!string(&field))
                        return false;
                    node->next = count + 1;
                    if (get(idx, field))
                        return false;
                    space();
                    if (!take(':'))
                        return false;
                }
                if (!parse(field, depth + 1))
                    return false;
                space();
            } while (take(','));
            if (!take(close))
                return false;
        }
    } else if (!word(S("true")) && !word(S("false")) && !word(S("null"))) {
        size_t start = pos;
        take('-');
        if (!take('0') && !digits())
            return false;
        if (take('.') && !digits())
            return false;
        if (take('e') || take('E')) {
            if (!take('+'))
                take('-');
            if (!digits())
                return false;
        }
        node->kind = '#';
        node->value = (Str){input + start, pos - start};
    }
    node->next = count + 1;
    return true;
}
static bool read_request(size_t n) {
    pos = count = 0;
    end = n;
    if (n > LIMIT || !parse(S(""), 0) || nodes[1].kind != '{')
        return false;
    space();
    return pos == n;
}
