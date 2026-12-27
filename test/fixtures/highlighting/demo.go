package sample
type Box[T any] struct { Value T }
func Read[T any](b Box[T]) T { return b.Value }
