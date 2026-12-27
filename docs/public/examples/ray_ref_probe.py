"""Run with Python 3.13 and Ray 2.61.0. Local processes only."""
import ray


@ray.remote
def decode():
    return bytes(128 * 1024)


@ray.remote
def inspect_argument(arg):
    if isinstance(arg, list):
        assert isinstance(arg[0], ray.ObjectRef)
        return "ObjectRef", len(ray.get(arg[0]))
    assert isinstance(arg, bytes)
    return "bytes", len(arg)


if __name__ == "__main__":
    ray.init(address="local", num_cpus=2, include_dashboard=False)
    try:
        frames = decode.remote()
        ready, _ = ray.wait([frames], fetch_local=False)
        top = inspect_argument.remote(ready[0])
        nested = inspect_argument.remote([ready[0]])
        results = ray.get([top, nested])
        assert results == [("bytes", 131072), ("ObjectRef", 131072)]
        print(results)
    finally:
        ray.shutdown()
