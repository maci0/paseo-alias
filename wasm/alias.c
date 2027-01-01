#include "aliases.h"

static void server(unsigned req) {
    Str method = VAL(req, "method");
    unsigned data = GET(req, "input");
    Str args = VAL(data, "args"), text = VAL(data, "text"), result = S("");
    if (IS(method, "hexu.manifest")) {
        O("{\"output\":{\"methods\":[\"alias.expand\",\"alias.parse\",\"alias.draft\",\"alias."
          "preview\",\"alias.filter\"],"
          "\"stringMap\":{\"id\":\"aliases\",\"watch\":\"alias.watch\"}}}");
        return;
    }
    if (!load_map(GET(data, "aliases")))
        return;
    O("{\"output\":");
    if (IS(method, "alias.parse")) {
        Change c = command(args);
        if (c.verb == LIST)
            O("{\"kind\":\"list\"}");
        else if (c.verb != INVALID) {
            if (c.verb == ADD) {
                O("{\"kind\":\"add\",\"text\":");
                Q(c.text);
            } else
                O("{\"kind\":\"remove\"");
            O(",\"name\":");
            Q(c.name);
            O("}");
        }
    } else if (IS(method, "alias.expand") || IS(method, "alias.draft")) {
        if (IS(method, "alias.expand") ? expand(VAL(data, "name"), args, &result)
                                       : draft(text, &result)) {
            O("{\"kind\":\"prompt\",\"text\":");
            Q(result);
            O("}");
        } else
            O("null");
    } else if (IS(method, "alias.preview"))
        Q(preview(text));
    else if (IS(method, "alias.filter")) {
        search(VAL(data, "query"));
        O("[");
        bool comma = false;
        for (size_t i = 0; i < total; i++)
            if (matches(aliases[i])) {
                if (comma)
                    O(",");
                Q(aliases[i].name);
                comma = true;
            }
        O("]");
    } else
        fail(S("Unknown method."));
    O("}");
}

// The server owns the map. Keep only unsaved fields, row state and an
// outstanding write's correlation ID between screen events.
typedef enum { BROWSE, NEW, EDIT, CONFIRM } Mode;
static Mode mode;
static Buf query, name, body, original, sample, label, manager_call;
static bool saving;
static size_t page;
static Str revision;
static bool interactive, comma;
static void effect(void) {
    if (comma)
        O(",");
    comma = true;
}
static void answer(Str call, Str message) {
    if (!call.n)
        return;
    effect();
    O("{\"kind\":\"answer\",\"call\":");
    append(&out, call);
    if (message.n) {
        O(",\"error\":");
        Q(message);
    }
    O("}");
}
static void toast(Str msg) {
    effect();
    O("{\"kind\":\"toast\",\"variant\":\"error\",\"message\":");
    Q(msg);
    O("}");
}
static void describe(Str call) {
    effect();
    O("{\"kind\":\"answer\",\"call\":");
    append(&out, call);
    O(",\"output\":{\"actions\":[{\"id\":\"/alias\",\"title\":\"Define your own slash commands\","
      "\"description\":\"Add, remove or list your own slash commands.\",\"effect\":\"change\","
      "\"input\":{\"type\":\"object\",\"properties\":{\"args\":{\"type\":\"string\"}}}}]}}");
}
static void save(Change change, Str call) {
    if (saving) {
        fail(S("Another alias is being saved."));
        return;
    }
    if (!revision.n) {
        fail(S("Aliases are not loaded. Try again, or open the Aliases screen for details."));
        return;
    }
    bool exists = lookup(change.name) != NULL;
    if (change.verb == REMOVE && !exists) {
        unknown(change.name);
        return;
    }
    if (change.verb == ADD && !exists && total == MAX_NAMES) {
        fail(S("Too many aliases (maximum 256)."));
        return;
    }
    effect();
    O("{\"kind\":\"rpc\",\"call\":1,\"method\":\"settings.aliases.write\",\"input\":{"
      "\"revision\":");
    Q(revision);
    O(",\"values\":{\"aliases\":{");
    bool first = true;
    for (size_t i = 0; i < total; i++) {
        Alias a = aliases[i];
        if (equal(a.name, change.name))
            continue;
        if (!first)
            O(",");
        Q(a.name);
        O(":");
        Q(a.text);
        first = false;
    }
    if (change.verb == ADD) {
        if (!first)
            O(",");
        Q(change.name);
        O(":");
        Q(change.text);
    }
    O("}}}}");
    saving = true;
    assign(&manager_call, call);
}
static void handle_command(unsigned event, bool act, Str call) {
    Str id = VAL(event, "id"), args = act ? VAL(GET(event, "input"), "args") : VAL(event, "value");
    if (IS(id, "/alias")) {
        Change c = command(args);
        if (c.verb == LIST) {
            effect();
            O("{\"kind\":\"openScreen\",\"screenId\":\"aliases\"}");
            answer(call, S(""));
        } else if (c.verb != INVALID)
            save(c, call);
    } else if (act)
        fail(S("Unknown action."));
    else {
        Str text;
        if (!starts(id, S("/")) || !valid_name(skip(id, 1)))
            unknown(skip(id, 1));
        else if (expand(skip(id, 1), args, &text)) {
            effect();
            O("{\"kind\":\"sendMessage\",\"agentId\":");
            Q(VAL(1, "agentId"));
            O(",\"call\":2,\"text\":");
            Q(text);
            O("}");
        }
    }
}
static void close_form(void) {
    mode = BROWSE;
    reset(&name);
    reset(&body);
    reset(&sample);
    reset(&original);
}
static void replies(unsigned array) {
    for (unsigned i = array + 1; i < nodes[array].next; i = nodes[i].next) {
        Str msg = VAL(i, "error");
        if (IS(VAL(i, "call"), "2") && msg.n)
            toast(msg);
        if (!saving || !IS(VAL(i, "call"), "1"))
            continue;
        unsigned output = GET(i, "output");
        saving = false;
        if (IS(VAL(output, "status"), "saved"))
            close_form();
        else {
            if (!msg.n)
                msg = VAL(output, "error");
            problem(S("Alias not saved: "), msg, S(""));
            toast(view(&error));
        }
        answer(view(&manager_call), view(&error));
        reset(&manager_call);
    }
}
static bool opened[MAX_NAMES];
static Buf expanded_keys;
static Str expanded[MAX_NAMES];
static size_t expanded_count;
static size_t open_index(Str key) {
    for (size_t i = 0; i < expanded_count; i++)
        if (equal(expanded[i], key))
            return i;
    return MAX_NAMES;
}
static void toggle(Str key) {
    size_t pos = open_index(key);
    if (pos < MAX_NAMES) {
        size_t width = expanded[pos].n;
        expanded_count--;
        for (size_t i = pos; i < expanded_count; i++) {
            Str next = expanded[i + 1];
            char *dest = expanded_keys.data + (next.p - expanded_keys.data) - width;
            __builtin_memmove(dest, next.p, next.n);
            expanded[i] = (Str){dest, next.n};
        }
        expanded_keys.n -= width;
    } else if (expanded_count < MAX_NAMES && key.n <= LIMIT - expanded_keys.n) {
        expanded[expanded_count++] = (Str){expanded_keys.data + expanded_keys.n, key.n};
        append(&expanded_keys, key);
    }
}
static void input_change(Str id, Str v) {
    if (saving)
        return;
    if (IS(id, "search")) {
        assign(&query, v);
        page = 0;
    }
    if (IS(id, "name") && mode == NEW) {
        Str clean = left(v);
        if (starts(clean, S("/"))) {
            while (starts(clean, S("/")))
                clean = skip(clean, 1);
            v = clean;
        }
        size_t count_chars = fold(v, folded);
        Buf *next = &scratch[0];
        reset(next);
        for (size_t i = 0; i < count_chars; i++) {
            char bytes[4];
            size_t width = utf8(bytes, folded[i]);
            append(next, (Str){bytes, width});
        }
        if (next->failed)
            fail(S("Alias name too long."));
        else
            assign(&name, view(next));
    }
    if (IS(id, "body"))
        assign(&body, v);
    if (IS(id, "args"))
        assign(&sample, v);
}
static void press(Str id) {
    if (saving)
        return;
    if (IS(id, "new")) {
        close_form();
        mode = NEW;
        reset(&query);
        page = 0;
        return;
    }
    if (IS(id, "cancel")) {
        close_form();
        return;
    }
    if (IS(id, "next")) {
        if (page < MAX_NAMES)
            page++;
        return;
    }
    if (IS(id, "previous")) {
        if (page)
            page--;
        return;
    }
    if (IS(id, "clear")) {
        page = 0;
        reset(&query);
        return;
    }
    if (IS(id, "confirm") && mode == CONFIRM) {
        const Alias *a = lookup(view(&name));
        if (!a || !equal(a->text, view(&original))) {
            close_form();
            fail(S("Alias changed. Review it before removing."));
            return;
        }
        save((Change){REMOVE, view(&name), S("")}, S(""));
        return;
    }
    if (IS(id, "save") && (mode == NEW || mode == EDIT)) {
        Str key = mode == NEW ? trim(view(&name)) : view(&name), text = trim(view(&body));
        if (mode == NEW) {
            if (!key.n) {
                fail(S("Enter a name"));
                return;
            }
            if (!validate(key))
                return;
            if (lookup(key)) {
                problem(S("/"), key, S(" already exists. Edit it in the list below."));
                return;
            }
        }
        if (!text.n) {
            fail(S("Enter a command or prompt"));
            return;
        }
        save((Change){ADD, key, text}, S(""));
        return;
    }
    if (id.n < 2 || id.p[1] != ':')
        return;
    Str key = skip(id, 2);
    const Alias *a = lookup(key);
    if (!a)
        return;
    if (id.p[0] == 'c') {
        effect();
        O("{\"kind\":\"copy\",\"text\":");
        Q(a->text);
        O("}");
        effect();
        O("{\"kind\":\"toast\",\"variant\":\"success\",\"message\":\"Copied\"}");
    } else if (id.p[0] == 't')
        toggle(key);
    else if (id.p[0] == 'e' || id.p[0] == 'r') {
        mode = id.p[0] == 'e' ? EDIT : CONFIRM;
        assign(&name, key);
        assign(&original, a->text);
        assign(&body, a->text);
        reset(&sample);
    }
}
static void text(Str value) {
    O(",{\"kind\":\"text\",\"selectable\":true,\"text\":");
    Q(value);
    O("}");
}
static void field(Str id, Str hint, Str value, bool multi) {
    O(",{\"kind\":\"input\",\"inputId\":");
    Q(id);
    O(",\"placeholder\":");
    Q(hint);
    O(",\"value\":");
    Q(value);
    if (multi)
        O(",\"multiline\":true");
    if (saving)
        O(",\"editable\":false");
    O("}");
}
static void button(Str action, Str title, bool disabled) {
    O(",{\"kind\":\"button\",\"actionId\":");
    Q(action);
    O(",\"label\":");
    Q(title);
    if (disabled || saving)
        O(",\"disabled\":true");
    O("}");
}
static Str join(Str a, Str b) {
    assign(&label, a);
    append(&label, b);
    return view(&label);
}
static void editor(void) {
    const Alias *a = lookup(view(&name));
    if (mode == NEW) {
        text(S("New alias"));
        field(S("name"), S("Name"), view(&name), false);
        text(S("Lowercase letters, digits or -, starting with a letter"));
    } else
        text(join(S("/"), view(&name)));
    field(S("body"), S("Command or prompt"), view(&body), true);
    text(S("Use {args} to place arguments, or omit it to append them."));
    field(S("args"), S("Preview arguments"), view(&sample), false);
    Str key = trim(view(&name)), v = trim(view(&body)), result;
    if (v.n && key.n) {
        // Substitute the tentative text only while computing the preview.
        size_t i = 0;
        while (i < total && !equal(aliases[i].name, key))
            i++;
        if (i < MAX_NAMES) {
            Alias old = aliases[i];
            bool extra = i == total;
            if (extra)
                total++;
            aliases[i] = (Alias){key, v};
            if (expand(key, view(&sample), &result))
                text(join(S("Preview: "), preview(result)));
            aliases[i] = old;
            if (extra)
                total--;
        }
    }
    if (mode == EDIT && a && !equal(view(&original), a->text))
        text(S("Changed on another client. Saving replaces that version."));
    button(S("cancel"), S("Cancel"), false);
    button(S("save"), mode == NEW ? S("Add alias") : S("Save"),
           mode == EDIT && (!v.n || (a && equal(a->text, v))));
}
static void list(void) {
    field(S("search"), S("Search aliases"), view(&query), false);
    if (query.n)
        button(S("clear"), S("Clear search"), false);
    button(S("new"), S("New alias"), !revision.n);
    search(view(&query));
    size_t count_visible = 0;
    for (size_t i = 0; i < total; i++) {
        opened[i] = matches(aliases[i]);
        if (opened[i])
            count_visible++;
    }
    if (!count_visible)
        text(total ? S("No matching aliases") : S("No aliases yet"));
    const size_t rows = 6;
    if (page * rows >= count_visible)
        page = 0;
    size_t index = 0;
    for (size_t i = 0; i < total; i++) {
        Alias a = aliases[i];
        if (!opened[i] || index++ / rows != page)
            continue;
        Buf *title = &scratch[0];
        assign(title, S("/"));
        append(title, a.name);
        button(join(S("t:"), a.name), view(title), false);
        bool open = open_index(a.name) != MAX_NAMES;
        if (!valid_name(a.name))
            text(S("Name not allowed"));
        if (open)
            text(starts(left(a.text), S("/")) ? S("Command") : S("Prompt"));
        text(open ? a.text : preview(a.text));
        button(join(S("c:"), a.name), S("Copy"), false);
        if (open) {
            button(join(S("e:"), a.name), S("Edit"), false);
            button(join(S("r:"), a.name), S("Remove"), false);
        }
    }
    if (page)
        button(S("previous"), S("Previous"), false);
    if ((page + 1) * rows < count_visible)
        button(S("next"), S("Next"), false);
}
static void commands(void) {
    O(",\"commands\":[{\"id\":\"/alias\",\"title\":\"Define your own slash "
      "commands\",\"context\":\"workspace\",\"hint\":\"add | remove | list\"}");
    for (size_t i = 0; i < total; i++) {
        Alias a = aliases[i];
        if (!valid_name(a.name))
            continue;
        O(",{\"id\":");
        Q(join(S("/"), a.name));
        Str desc = trim(preview(a.text));
        O(",\"title\":");
        Q(desc.n ? desc : S("Empty alias"));
        O(",\"context\":\"agent\",\"hint\":\"[args]\"}");
    }
    O("]");
}
static void screen(void) {
    interactive = nodes[GET(1, "interactive")].kind == 't';
    revision = VAL(1, "revision");
    unsigned event = GET(1, "event");
    Str kind = VAL(event, "kind"), id = VAL(event, "id");
    bool act = IS(kind, "act");
    Str call = nodes[GET(event, "call")].kind == '#' ? VAL(event, "call") : S("");
    O("{\"gen\":1");
    if (interactive) {
        O(",\"effects\":[");
        comma = false;
    }
    if (load_map(GET(1, "aliases"))) {
        if (interactive)
            replies(GET(1, "answers"));
        for (size_t i = expanded_count; i > 0; i--) {
            if (!lookup(expanded[i - 1]))
                toggle(expanded[i - 1]);
        }
        if (mode != NEW && mode != BROWSE && !lookup(view(&name)))
            close_form();
        if (IS(kind, "input"))
            input_change(id, VAL(event, "value"));
        if (interactive) {
            if (IS(kind, "press"))
                press(id);
            if (IS(kind, "command") || act)
                handle_command(event, act, call);
            if (IS(kind, "describe") && call.n)
                describe(call);
            if (error.n && event) {
                if (act)
                    answer(call, view(&error));
                else
                    toast(view(&error));
            }
        }
    }
    if (interactive) {
        O("]");
        commands();
    }
    O(",\"screens\":[{\"id\":\"aliases\",\"title\":\"Aliases\",\"tree\":{\"kind\":\"vstack\","
      "\"children\":["
      "{\"kind\":\"text\",\"bold\":true,\"text\":\"Slash commands\"}");
    if (!revision.n)
        text(S("Aliases are not loaded."));
    if (error.n)
        text(view(&error));
    reset(&error);
    if (mode == BROWSE)
        list();
    else if (mode == CONFIRM) {
        text(join(S("Remove /"), view(&name)));
        text(view(&original));
        button(S("cancel"), S("Keep alias"), false);
        button(S("confirm"), S("Confirm removal"), false);
    } else
        editor();
    if (error.n)
        text(view(&error));
    if (saving)
        text(S("Saving..."));
    O("]}}]}");
}

static void evaluate(size_t length) {
    reset(&out);
    reset(&error);
    if (!read_request(length)) {
        O("{\"error\":\"Invalid JSON request.\"}");
        return;
    }
    if (GET(1, "method")) {
        server(1);
        if (error.n) {
            reset(&out);
            O("{\"error\":");
            Q(error.n <= 1024 ? view(&error) : S("Invalid alias input."));
            O("}");
        }
    } else {
        bool pending = saving;
        screen();
        if (out.failed) {
            if (!pending)
                saving = false;
            reset(&out);
            O("{\"gen\":1,\"screens\":[{\"id\":\"aliases\",\"title\":\"Aliases\",\"tree\":{"
              "\"kind\":\"text\","
              "\"text\":\"Alias screen exceeds 524288 bytes (512 KiB). Shorten the prompt or alias "
              "list.\"}}]}");
        }
    }
    if (out.failed) {
        reset(&out);
        O("{\"error\":\"Response exceeds 524288 bytes (512 KiB).\"}");
    }
}
#ifdef __wasm__
__attribute__((export_name("hexu_input_v1"))) char *hexu_input_v1(void) { return input; }
__attribute__((export_name("hexu_eval_v1"))) uint64_t hexu_eval_v1(uint32_t length) {
    evaluate(length);
    return ((uint64_t)(uintptr_t)out.data << 32) | out.n;
}
#else
#include <stdio.h>
int main(void) {
    int c;
    size_t n = 0;
    while ((c = getchar()) != EOF) {
        if (c == '\n') {
            evaluate(n);
            fwrite(out.data, 1, out.n, stdout);
            putchar('\n');
            fflush(stdout);
            n = 0;
        } else if (n < LIMIT)
            input[n++] = (char)c;
        else
            n = LIMIT + 1;
    }
    return 0;
}
#endif
