class Box {
    static LIMIT = 1;
    constructor(value) {
        this.value = value;
    }
    get() {
        return this.value;
    }
}
const box = new Box(1);
const options = { value: box.get() };
console.log(options.value, Box.LIMIT);
