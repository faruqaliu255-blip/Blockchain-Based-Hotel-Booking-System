(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-HOTEL-ID u101)
(define-constant ERR-INVALID-ROOM-ID u102)
(define-constant ERR-INVALID-CHECK-IN u103)
(define-constant ERR-INVALID-CHECK-OUT u104)
(define-constant ERR-INVALID-AMOUNT u105)
(define-constant ERR-BOOKING-NOT-FOUND u106)
(define-constant ERR-INVALID-STATUS u107)
(define-constant ERR-ALREADY-CONFIRMED u108)
(define-constant ERR-PAST-CHECK-IN u109)
(define-constant ERR-INVALID-GUEST u110)
(define-constant ERR-INSUFFICIENT-FUNDS u111)
(define-constant ERR-AVAILABILITY-CHECK-FAILED u112)
(define-constant ERR-ESCROW-LOCK-FAILED u113)
(define-constant ERR-ESCROW-RELEASE-FAILED u114)
(define-constant ERR-CANCELLATION-NOT-ALLOWED u115)
(define-constant ERR-INVALID-CANCELLATION-FEE u116)
(define-constant ERR-HOTEL-NOT-REGISTERED u117)
(define-constant ERR-ROOM-NOT-AVAILABLE u118)
(define-constant ERR-INVALID-BOOKING-ID u119)
(define-constant ERR-MAX-BOOKINGS-EXCEEDED u120)
(define-constant ERR-INVALID-UPDATE-PARAM u121)
(define-constant ERR-GUEST-NOT-MATCH u122)
(define-constant ERR-HOTEL-OWNER-NOT-MATCH u123)
(define-constant ERR-INVALID-DATE-RANGE u124)

(define-data-var booking-counter uint u0)
(define-data-var max-bookings uint u10000)
(define-data-var cancellation-fee-rate uint u10)
(define-data-var authority-contract (optional principal) none)

(define-map bookings
  { booking-id: uint }
  {
    hotel-id: uint,
    room-id: uint,
    guest: principal,
    check-in: uint,
    check-out: uint,
    amount: uint,
    status: (string-ascii 20),
    timestamp: uint
  }
)

(define-map bookings-by-guest
  { guest: principal }
  (list 100 uint)
)

(define-map bookings-by-hotel
  { hotel-id: uint }
  (list 100 uint)
)

(define-map booking-updates
  { booking-id: uint }
  {
    updated-status: (string-ascii 20),
    update-timestamp: uint,
    updater: principal
  }
)

(define-read-only (get-booking (id uint))
  (map-get? bookings { booking-id: id })
)

(define-read-only (get-booking-updates (id uint))
  (map-get? booking-updates { booking-id: id })
)

(define-read-only (get-bookings-for-guest (guest principal))
  (default-to (list) (map-get? bookings-by-guest { guest: guest }))
)

(define-read-only (get-bookings-for-hotel (hotel uint))
  (default-to (list) (map-get? bookings-by-hotel { hotel-id: hotel }))
)

(define-private (validate-hotel-id (hotel uint))
  (if (> hotel u0)
      (ok true)
      (err ERR-INVALID-HOTEL-ID))
)

(define-private (validate-room-id (room uint))
  (if (> room u0)
      (ok true)
      (err ERR-INVALID-ROOM-ID))
)

(define-private (validate-check-in (checkin uint))
  (if (>= checkin block-height)
      (ok true)
      (err ERR-INVALID-CHECK-IN))
)

(define-private (validate-check-out (checkout uint) (checkin uint))
  (if (> checkout checkin)
      (ok true)
      (err ERR-INVALID-CHECK-OUT))
)

(define-private (validate-amount (amt uint))
  (if (> amt u0)
      (ok true)
      (err ERR-INVALID-AMOUNT))
)

(define-private (validate-status (stat (string-ascii 20)))
  (if (or (is-eq stat "pending") (is-eq stat "confirmed") (is-eq stat "checked-in") (is-eq stat "cancelled"))
      (ok true)
      (err ERR-INVALID-STATUS))
)

(define-private (validate-guest (g principal))
  (if (not (is-eq g tx-sender))
      (ok true)
      (err ERR-INVALID-GUEST))
)

(define-private (validate-booking-id (id uint))
  (if (< id (var-get booking-counter))
      (ok true)
      (err ERR-INVALID-BOOKING-ID))
)

(define-private (validate-hotel-registered (hotel uint))
  (match (contract-call? .HotelRegistry get-hotel hotel)
    some-hotel (ok true)
    (err ERR-HOTEL-NOT-REGISTERED))
)

(define-private (validate-room-available (hotel uint) (room uint) (checkin uint) (checkout uint))
  (contract-call? .AvailabilityTracker check-availability hotel room checkin checkout)
)

(define-public (set-authority-contract (contract-principal principal))
  (begin
    (asserts! (is-none (var-get authority-contract)) (err ERR-NOT-AUTHORIZED))
    (var-set authority-contract (some contract-principal))
    (ok true)
  )
)

(define-public (set-max-bookings (new-max uint))
  (begin
    (asserts! (is-some (var-get authority-contract)) (err ERR-NOT-AUTHORIZED))
    (asserts! (> new-max u0) (err ERR-INVALID-UPDATE-PARAM))
    (var-set max-bookings new-max)
    (ok true)
  )
)

(define-public (set-cancellation-fee-rate (new-rate uint))
  (begin
    (asserts! (is-some (var-get authority-contract)) (err ERR-NOT-AUTHORIZED))
    (asserts! (<= new-rate u50) (err ERR-INVALID-CANCELLATION-FEE))
    (var-set cancellation-fee-rate new-rate)
    (ok true)
  )
)

(define-public (book-room (hotel-id uint) (room-id uint) (check-in uint) (check-out uint) (amount uint))
  (let
    (
      (booking-id (var-get booking-counter))
      (is-available (validate-room-available hotel-id room-id check-in check-out))
    )
    (try! (validate-hotel-id hotel-id))
    (try! (validate-room-id room-id))
    (try! (validate-check-in check-in))
    (try! (validate-check-out check-out check-in))
    (try! (validate-amount amount))
    (try! (validate-hotel-registered hotel-id))
    (asserts! is-available (err ERR-ROOM-NOT-AVAILABLE))
    (asserts! (< booking-id (var-get max-bookings)) (err ERR-MAX-BOOKINGS-EXCEEDED))
    (try! (contract-call? .PaymentEscrow lock-funds booking-id amount))
    (map-set bookings
      { booking-id: booking-id }
      {
        hotel-id: hotel-id,
        room-id: room-id,
        guest: tx-sender,
        check-in: check-in,
        check-out: check-out,
        amount: amount,
        status: "confirmed",
        timestamp: block-height
      }
    )
    (map-set bookings-by-guest { guest: tx-sender } (cons booking-id (default-to (list) (map-get? bookings-by-guest { guest: tx-sender }))))
    (map-set bookings-by-hotel { hotel-id: hotel-id } (cons booking-id (default-to (list) (map-get? bookings-by-hotel { hotel-id: hotel-id }))))
    (var-set booking-counter (+ booking-id u1))
    (print { event: "booking-created", id: booking-id })
    (ok booking-id)
  )
)

(define-public (confirm-checkin (booking-id uint))
  (let ((booking (map-get? bookings { booking-id: booking-id })))
    (match booking
      b
        (begin
          (asserts! (is-eq (get status b) "confirmed") (err ERR-INVALID-STATUS))
          (asserts! (>= block-height (get check-in b)) (err ERR-PAST-CHECK-IN))
          (try! (contract-call? .HotelRegistry get-hotel-owner (get hotel-id b)))
          (asserts! (is-eq tx-sender (unwrap! (contract-call? .HotelRegistry get-hotel-owner (get hotel-id b)) (err ERR-NOT-AUTHORIZED))) (err ERR-HOTEL-OWNER-NOT-MATCH))
          (try! (contract-call? .PaymentEscrow release-funds booking-id (get amount b)))
          (map-set bookings { booking-id: booking-id }
            (merge b { status: "checked-in" }))
          (map-set booking-updates { booking-id: booking-id }
            {
              updated-status: "checked-in",
              update-timestamp: block-height,
              updater: tx-sender
            }
          )
          (print { event: "checkin-confirmed", id: booking-id })
          (ok true)
        )
      (err ERR-BOOKING-NOT-FOUND)
    )
  )
)

(define-public (cancel-booking (booking-id uint))
  (let ((booking (map-get? bookings { booking-id: booking-id })))
    (match booking
      b
        (begin
          (asserts! (is-eq (get guest b) tx-sender) (err ERR-GUEST-NOT-MATCH))
          (asserts! (is-eq (get status b) "confirmed") (err ERR-INVALID-STATUS))
          (asserts! (< block-height (get check-in b)) (err ERR-CANCELLATION-NOT-ALLOWED))
          (let ((fee (/ (* (get amount b) (var-get cancellation-fee-rate)) u100))
                (refund (- (get amount b) fee)))
            (try! (contract-call? .PaymentEscrow refund-funds booking-id refund))
            (try! (contract-call? .PaymentEscrow release-fee booking-id fee (unwrap! (contract-call? .HotelRegistry get-hotel-owner (get hotel-id b)) (err ERR-NOT-AUTHORIZED))))
          )
          (map-set bookings { booking-id: booking-id }
            (merge b { status: "cancelled" }))
          (map-set booking-updates { booking-id: booking-id }
            {
              updated-status: "cancelled",
              update-timestamp: block-height,
              updater: tx-sender
            }
          )
          (print { event: "booking-cancelled", id: booking-id })
          (ok true)
        )
      (err ERR-BOOKING-NOT-FOUND)
    )
  )
)

(define-public (update-booking-status (booking-id uint) (new-status (string-ascii 20)))
  (let ((booking (map-get? bookings { booking-id: booking-id })))
    (match booking
      b
        (begin
          (asserts! (or (is-eq tx-sender (get guest b)) (is-eq tx-sender (unwrap! (contract-call? .HotelRegistry get-hotel-owner (get hotel-id b)) (err ERR-NOT-AUTHORIZED)))) (err ERR-NOT-AUTHORIZED))
          (try! (validate-status new-status))
          (asserts! (not (is-eq (get status b) new-status)) (err ERR-INVALID-STATUS))
          (map-set bookings { booking-id: booking-id }
            (merge b { status: new-status }))
          (map-set booking-updates { booking-id: booking-id }
            {
              updated-status: new-status,
              update-timestamp: block-height,
              updater: tx-sender
            }
          )
          (print { event: "status-updated", id: booking-id })
          (ok true)
        )
      (err ERR-BOOKING-NOT-FOUND)
    )
  )
)

(define-public (get-booking-count)
  (ok (var-get booking-counter))
)