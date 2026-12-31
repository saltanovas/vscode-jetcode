class Box<T> {
    static readonly LIMIT = 1;
    constructor(public value: T) {}
    get(): T {
        return this.value;
    }
}
const box = new Box<number>(1);
const options = { value: box.get() };
console.log(options.value, Box.LIMIT);
