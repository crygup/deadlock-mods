from collections import defaultdict
import struct
import subprocess
import xml.etree.ElementTree as ET
from zlib import crc32


def resource_blocks(raw):
    _, header, version, table, count = struct.unpack_from("<IHHII", raw)
    assert header == 12 and table == 8
    blocks = {}
    for pos in range(16, 16 + 12 * count, 12):
        name, offset, size = struct.unpack_from("<4sII", raw, pos)
        start = pos + 4 + offset
        blocks[name] = raw[start:start + size]
    return version, blocks


def resource(version, blocks):
    count = len(blocks)
    output = bytearray(16 + 12 * count)
    for index, (name, data) in enumerate(blocks.items()):
        output.extend(bytes(-len(output) % 16))
        pos = 16 + 12 * index
        struct.pack_into("<4sII", output, pos, name, len(output) - pos - 4, len(data))
        output.extend(data)
    struct.pack_into("<IHHII", output, 0, len(output), 12, version, 8, count)
    return output


def extend_styles(raw, source):
    version, blocks = resource_blocks(raw)
    data = blocks[b"DATA"]
    count = struct.unpack_from("<H", data, 4)[0]
    start = 6
    for _ in range(count):
        start = data.index(b"\0", start) + (9 if version >= 3 else 5)
    body = data[start:] + b"\n\n" + source.read_text(encoding="utf-8-sig").encode()
    blocks[b"DATA"] = struct.pack("<I", crc32(body)) + data[4:start] + body
    blocks.pop(b"SrMa", None)
    return resource(version, blocks)


def compile_layout(compiler, xml, path, raw):
    source = path.with_suffix(".xml")
    ET.indent(xml)
    source.write_bytes(ET.tostring(xml, encoding="utf-8"))
    subprocess.run(["dotnet", str(compiler), "compile", "--input", str(source),
                    "--output", str(path)], check=True)
    version, blocks = resource_blocks(raw)
    _, compiled = resource_blocks(path.read_bytes())
    blocks[b"DATA"] = compiled[b"DATA"]
    blocks[b"LaCo"] = compiled[b"LaCo"]
    return resource(version, blocks)


def write_vpk(path, entries):
    groups = defaultdict(lambda: defaultdict(list))
    for name, data in entries.items():
        folder, leaf = name.rsplit("/", 1)
        base, ext = leaf.rsplit(".", 1)
        groups[ext][folder].append((base, data))

    def token(value):
        return value.encode() + b"\0"

    tree = bytearray()
    contents = bytearray()
    for ext, folders in sorted(groups.items()):
        tree.extend(token(ext))
        for folder, files in sorted(folders.items()):
            tree.extend(token(folder))
            for name, data in sorted(files):
                tree.extend(token(name))
                if folder == "deadlock_local" and name == "settings" and ext == "json":
                    tree.extend(struct.pack("<IHHIIH", crc32(data), len(data), 0x7fff, 0, 0, 0xffff))
                    tree.extend(data)
                    continue
                tree.extend(struct.pack("<IHHIIH", crc32(data), 0, 0x7fff,
                                        len(contents), len(data), 0xffff))
                contents.extend(data)
            tree.append(0)
        tree.append(0)
    tree.append(0)
    header = struct.pack("<7I", 0x55aa1234, 2, len(tree), len(contents), 0, 0, 0)
    path.write_bytes(header + tree + contents)
