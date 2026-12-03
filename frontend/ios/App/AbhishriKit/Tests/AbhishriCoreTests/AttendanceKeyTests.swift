import XCTest
@testable import AbhishriCore

/// Mirrors functions/src/shared/attendanceKey.test.mjs. If the web rule changes, change both.
final class AttendanceKeyTests: XCTestCase {
    func isSafe(_ k: String) -> Bool {
        !k.isEmpty && !k.unicodeScalars.contains { $0.value < 0x20 || $0.value == 0x7F || ".#$[]/".unicodeScalars.contains($0) }
    }

    func testEmailBecomesSafeKey() {
        XCTAssertEqual(AttendanceKey.key("sibhi.gv@gmail.com"), "sibhi%2Egv@gmail%2Ecom")
    }

    func testGeneratedIdsUnchanged() {
        for id in ["Xk3pQ9wLm2Rt7vB1nZcA", "abc123", "student_01", "a-b_c"] {
            XCTAssertEqual(AttendanceKey.key(id), id)
            XCTAssertEqual(AttendanceKey.personId(id), id)
        }
    }

    func testEveryForbiddenCharacterRoundTrips() {
        for ch in [".", "#", "$", "[", "]", "/", "\u{0}", "\u{1F}", "\u{7F}"] {
            let id = "a\(ch)b"
            let key = AttendanceKey.key(id)
            XCTAssertTrue(isSafe(key), key)
            XCTAssertEqual(AttendanceKey.personId(key), id)
        }
    }

    func testEscapeCharacterRoundTrips() {
        for id in ["50%off@x.in", "a%2Eb", "%", "%%2E%", "first,last@x.in", "o'neil+tag@sub.example.co.in"] {
            XCTAssertTrue(isSafe(AttendanceKey.key(id)))
            XCTAssertEqual(AttendanceKey.personId(AttendanceKey.key(id)), id)
        }
        XCTAssertNotEqual(AttendanceKey.key("a.b"), AttendanceKey.key("a%2Eb"))
    }

    func testPaths() {
        XCTAssertEqual(AttendanceKey.path(.staff, day: "2026-12-03"), "modules/staff_directory/attendance/2026-12-03")
        XCTAssertEqual(AttendanceKey.path(.staff, day: "2026-12-03", personId: "sibhi.gv@gmail.com"),
                       "modules/staff_directory/attendance/2026-12-03/sibhi%2Egv@gmail%2Ecom")
        XCTAssertEqual(AttendanceKey.path(.students, day: "2026-12-03", personId: "Xk3pQ9wLm2Rt7vB1nZcA"),
                       "modules/student_directory/attendance/2026-12-03/Xk3pQ9wLm2Rt7vB1nZcA")
    }

    func testByPerson() {
        let day = ["sibhi%2Egv@gmail%2Ecom": 1, "Xk3pQ9wLm2Rt7vB1nZcA": 2]
        XCTAssertEqual(AttendanceKey.byPerson(day), ["sibhi.gv@gmail.com": 1, "Xk3pQ9wLm2Rt7vB1nZcA": 2])
    }
}
