import java.util.List;
import java.lang.Deprecated;
import static java.lang.Math.max;

@interface Marker { String name(); }
@Marker(name = "test")
record Point<T>(T value, int count) {
    T read() { return value; }
}

class Sample<T extends Number> {
    private final T item;
    private static final int LIMIT = 4;
    Sample(T item) { this.item = item; }
    /** @param arg a value */
    @Deprecated
    static int old(int arg) { return arg; }
    static void run() {
        var obj = new Sample<Integer>(1);
        var point = new Point<>("abc", LIMIT);
        String text = point.value() + "\n\t\"\\";
        int size = max(old(point.count()), obj.item.intValue());
        System.out.println(text + size);
    }
    List<T> wrap(T param) { return List.of(param); }
    Class<Marker> type = Marker.class;
    enum Mode { FAST, SLOW }
    Mode mode = Mode.FAST;
}
