// convert <xml folder> <out folder> <report.tsv>
// Writes the game's own files (.ydr .ytd .ytyp) from CodeWalker XML, then loads every one back and reports what is inside.
using System.Xml;
using System; using System.Collections.Generic; using System.IO; using System.IO.Compression; using System.Linq;
using CodeWalker.GameFiles;

var (src, dst, report) = (args[0], args[1], args[2]);
Directory.CreateDirectory(dst);
var console = Console.Out; Console.SetOut(TextWriter.Null);
var bad = 0; using var log = new StreamWriter(report);

foreach (var path in Directory.GetFiles(src, "*.xml").OrderBy(x => x, StringComparer.Ordinal))
{
    var file = Path.GetFileName(path);
    try
    {
        var fmt = XmlMeta.GetXMLFormat(file.ToLowerInvariant(), out var trim);
        var doc = new XmlDocument(); doc.Load(path);
        var data = XmlMeta.GetData(doc, fmt, Path.GetFullPath(src));
        if (data is null || data.Length == 0) throw new Exception("nothing was produced");
        data = Pack(data); var name = file[..^trim]; File.WriteAllBytes(Path.Combine(dst, name), data);
        log.WriteLine(string.Join('\t', new object[] { name, data.Length }.Concat(Inspect(name, File.ReadAllBytes(Path.Combine(dst, name))))));
    }
    catch (Exception e) { bad++; Console.Error.WriteLine($"FAILED {file}: {e.Message}"); }
}
console.WriteLine($"converted and loaded back, {bad} failed");
return bad == 0 ? 0 : 1;

// The game's resource files are a 16-byte header and deflated data: pack that part again, as small as it goes.
static byte[] Pack(byte[] data)
{
    if (BitConverter.ToUInt32(data, 0) != 0x37435352) return data;      // "RSC7"
    using var plain = new MemoryStream(); using (var z = new DeflateStream(new MemoryStream(data, 16, data.Length - 16), CompressionMode.Decompress)) z.CopyTo(plain);
    using var small = new MemoryStream(); small.Write(data, 0, 16);
    using (var z = new DeflateStream(small, CompressionLevel.SmallestSize, true)) z.Write(plain.ToArray());
    return small.Length < data.Length ? small.ToArray() : data;
}

static IEnumerable<object> Inspect(string name, byte[] data)
{
    switch (Path.GetExtension(name))
    {
        case ".ydr":
            var y = new YdrFile(); RpfFile.LoadResourceFile(y, data, 165); var d = y.Drawable;
            var dist = new[] { d.LodDistHigh, d.LodDistMed, d.LodDistLow, d.LodDistVlow };
            var levels = new[] { d.DrawableModels.High, d.DrawableModels.Med, d.DrawableModels.Low, d.DrawableModels.VLow };
            for (var k = 0; k < 4; k++)
            {
                if (levels[k] is null) continue;
                var g = levels[k].SelectMany(m => m.Geometries).ToArray();
                yield return $"{dist[k]}:{g.Sum(x => (int)x.IndicesCount / 3)}:{g.Sum(x => (int)x.VerticesCount)}:{g.Length}";
            }
            break;
        case ".ytd":
            var t = new YtdFile(); RpfFile.LoadResourceFile(t, data, 13);
            foreach (var x in t.TextureDict.Textures.data_items) yield return $"{x.Name}:{x.Width}:{x.Format}:{x.Levels}";
            break;
        case ".ytyp":
            var p = new YtypFile(); p.Load(data);
            foreach (var a in p.AllArchetypes) yield return $"{a.Name}:{a._BaseArchetypeDef.lodDist}";
            break;
    }
}
