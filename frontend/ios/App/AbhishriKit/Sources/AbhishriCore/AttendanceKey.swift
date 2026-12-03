import Foundation

/// Where attendance lives in the Realtime Database, and how a person's id becomes a key.
/// Mirrors functions/src/shared/attendanceKey.mjs (the web and Cloud Functions use that);
/// if one changes, change both. Never build these paths by hand.
///
/// RTDB keys can't contain . # $ [ ] / or control characters, but most staff records are
/// keyed by email. So the key is the id with those characters, and the escape character %
/// itself, written as %XX (upper-case hex): sibhi.gv@gmail.com -> sibhi%2Egv@gmail%2Ecom.
/// Generated ids contain none of them and come out unchanged.
public enum AttendanceKey {
    public enum Kind: String {
        case staff = "staff_directory"
        case students = "student_directory"
    }

    private static func isUnsafe(_ s: Unicode.Scalar) -> Bool {
        s.value < 0x20 || s.value == 0x7F || "%.#$[]/".unicodeScalars.contains(s)
    }

    /// The RTDB key for a person's id (staff email or generated id).
    public static func key(_ personId: String) -> String {
        var out = String.UnicodeScalarView()
        for s in personId.unicodeScalars {
            if isUnsafe(s) {
                out.append(contentsOf: String(format: "%%%02X", s.value).unicodeScalars)
            } else {
                out.append(s)
            }
        }
        return String(out)
    }

    /// The person id a stored key stands for (the inverse of `key`).
    public static func personId(_ key: String) -> String {
        let hex = Array("0123456789ABCDEF".unicodeScalars)
        let scalars = Array(key.unicodeScalars)
        var out = String.UnicodeScalarView()
        var i = 0
        while i < scalars.count {
            if scalars[i] == "%", i + 2 < scalars.count,
               let hi = hex.firstIndex(of: scalars[i + 1]), let lo = hex.firstIndex(of: scalars[i + 2]),
               let s = Unicode.Scalar(UInt32(hi * 16 + lo)) {
                out.append(s)
                i += 3
            } else {
                out.append(scalars[i])
                i += 1
            }
        }
        return String(out)
    }

    /// The day node ('YYYY-MM-DD'), or one person's record in it.
    public static func path(_ kind: Kind, day: String, personId: String? = nil) -> String {
        let node = "modules/\(kind.rawValue)/attendance/\(day)"
        guard let personId else { return node }
        return "\(node)/\(key(personId))"
    }

    /// A day node's value keyed by person id instead of by stored key.
    public static func byPerson<V>(_ day: [String: V]) -> [String: V] {
        Dictionary(day.map { (personId($0.key), $0.value) }, uniquingKeysWith: { a, _ in a })
    }
}
