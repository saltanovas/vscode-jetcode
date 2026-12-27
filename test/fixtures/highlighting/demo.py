class Box:
    LIMIT = 1
    def __init__(self, value: int):
        self.value = value
    def read(self):
        return self.value
box = Box(1)
print(box.read(), Box.LIMIT)
