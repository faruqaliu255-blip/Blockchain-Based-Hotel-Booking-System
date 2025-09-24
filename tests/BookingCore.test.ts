import { describe, it, expect, beforeEach } from "vitest";
import { uintCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_HOTEL_ID = 101;
const ERR_INVALID_ROOM_ID = 102;
const ERR_INVALID_CHECK_IN = 103;
const ERR_INVALID_CHECK_OUT = 104;
const ERR_INVALID_AMOUNT = 105;
const ERR_BOOKING_NOT_FOUND = 106;
const ERR_INVALID_STATUS = 107;
const ERR_PAST_CHECK_IN = 109;
const ERR_INVALID_GUEST = 110;
const ERR_ROOM_NOT_AVAILABLE = 118;
const ERR_INVALID_BOOKING_ID = 119;
const ERR_MAX_BOOKINGS_EXCEEDED = 120;
const ERR_INVALID_UPDATE_PARAM = 121;
const ERR_GUEST_NOT_MATCH = 122;
const ERR_HOTEL_OWNER_NOT_MATCH = 123;
const ERR_INVALID_DATE_RANGE = 124;
const ERR_CANCELLATION_NOT_ALLOWED = 115;
const ERR_HOTEL_NOT_REGISTERED = 117;

interface Booking {
  hotelId: number;
  roomId: number;
  guest: string;
  checkIn: number;
  checkOut: number;
  amount: number;
  status: string;
  timestamp: number;
}

interface BookingUpdate {
  updatedStatus: string;
  updateTimestamp: number;
  updater: string;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class BookingCoreMock {
  state: {
    bookingCounter: number;
    maxBookings: number;
    cancellationFeeRate: number;
    authorityContract: string | null;
    bookings: Map<number, Booking>;
    bookingsByGuest: Map<string, number[]>;
    bookingsByHotel: Map<number, number[]>;
    bookingUpdates: Map<number, BookingUpdate>;
  } = {
    bookingCounter: 0,
    maxBookings: 10000,
    cancellationFeeRate: 10,
    authorityContract: null,
    bookings: new Map(),
    bookingsByGuest: new Map(),
    bookingsByHotel: new Map(),
    bookingUpdates: new Map(),
  };
  blockHeight: number = 100;
  caller: string = "ST1GUEST";
  hotelOwners: Map<number, string> = new Map();
  availability: Map<string, boolean> = new Map();
  escrowLocks: Map<number, number> = new Map();
  escrowReleases: Array<{ id: number; amount: number }> = [];
  refunds: Array<{ id: number; amount: number }> = [];
  fees: Array<{ id: number; amount: number; to: string }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      bookingCounter: 0,
      maxBookings: 10000,
      cancellationFeeRate: 10,
      authorityContract: null,
      bookings: new Map(),
      bookingsByGuest: new Map(),
      bookingsByHotel: new Map(),
      bookingUpdates: new Map(),
    };
    this.blockHeight = 100;
    this.caller = "ST1GUEST";
    this.hotelOwners = new Map();
    this.availability = new Map();
    this.escrowLocks = new Map();
    this.escrowReleases = [];
    this.refunds = [];
    this.fees = [];
  }

  setAvailability(hotel: number, room: number, checkIn: number, checkOut: number, available: boolean): void {
    const key = `${hotel}-${room}-${checkIn}-${checkOut}`;
    this.availability.set(key, available);
  }

  setHotelOwner(hotel: number, owner: string): void {
    this.hotelOwners.set(hotel, owner);
  }

  checkAvailability(hotel: number, room: number, checkIn: number, checkOut: number): boolean {
    const key = `${hotel}-${room}-${checkIn}-${checkOut}`;
    return this.availability.get(key) ?? false;
  }

  lockFunds(id: number, amount: number): Result<boolean> {
    this.escrowLocks.set(id, amount);
    return { ok: true, value: true };
  }

  releaseFunds(id: number, amount: number): Result<boolean> {
    if (!this.escrowLocks.has(id)) return { ok: false, value: false };
    this.escrowReleases.push({ id, amount });
    return { ok: true, value: true };
  }

  refundFunds(id: number, amount: number): Result<boolean> {
    if (!this.escrowLocks.has(id)) return { ok: false, value: false };
    this.refunds.push({ id, amount });
    return { ok: true, value: true };
  }

  releaseFee(id: number, amount: number, to: string): Result<boolean> {
    if (!this.escrowLocks.has(id)) return { ok: false, value: false };
    this.fees.push({ id, amount, to });
    return { ok: true, value: true };
  }

  setAuthorityContract(contractPrincipal: string): Result<boolean> {
    if (this.state.authorityContract !== null) return { ok: false, value: false };
    this.state.authorityContract = contractPrincipal;
    return { ok: true, value: true };
  }

  setMaxBookings(newMax: number): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: false };
    if (newMax <= 0) return { ok: false, value: false };
    this.state.maxBookings = newMax;
    return { ok: true, value: true };
  }

  setCancellationFeeRate(newRate: number): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: false };
    if (newRate > 50) return { ok: false, value: false };
    this.state.cancellationFeeRate = newRate;
    return { ok: true, value: true };
  }

  bookRoom(hotelId: number, roomId: number, checkIn: number, checkOut: number, amount: number): Result<number> {
    if (hotelId <= 0) return { ok: false, value: ERR_INVALID_HOTEL_ID };
    if (roomId <= 0) return { ok: false, value: ERR_INVALID_ROOM_ID };
    if (checkIn < this.blockHeight) return { ok: false, value: ERR_INVALID_CHECK_IN };
    if (checkOut <= checkIn) return { ok: false, value: ERR_INVALID_CHECK_OUT };
    if (amount <= 0) return { ok: false, value: ERR_INVALID_AMOUNT };
    if (!this.hotelOwners.has(hotelId)) return { ok: false, value: ERR_HOTEL_NOT_REGISTERED };
    if (!this.checkAvailability(hotelId, roomId, checkIn, checkOut)) return { ok: false, value: ERR_ROOM_NOT_AVAILABLE };
    if (this.state.bookingCounter >= this.state.maxBookings) return { ok: false, value: ERR_MAX_BOOKINGS_EXCEEDED };
    const id = this.state.bookingCounter;
    this.lockFunds(id, amount);
    const booking: Booking = {
      hotelId,
      roomId,
      guest: this.caller,
      checkIn,
      checkOut,
      amount,
      status: "confirmed",
      timestamp: this.blockHeight,
    };
    this.state.bookings.set(id, booking);
    const guestBookings = this.state.bookingsByGuest.get(this.caller) ?? [];
    guestBookings.push(id);
    this.state.bookingsByGuest.set(this.caller, guestBookings);
    const hotelBookings = this.state.bookingsByHotel.get(hotelId) ?? [];
    hotelBookings.push(id);
    this.state.bookingsByHotel.set(hotelId, hotelBookings);
    this.state.bookingCounter++;
    return { ok: true, value: id };
  }

  confirmCheckin(bookingId: number): Result<boolean> {
    const booking = this.state.bookings.get(bookingId);
    if (!booking) return { ok: false, value: false };
    if (booking.status !== "confirmed") return { ok: false, value: false };
    if (this.blockHeight < booking.checkIn) return { ok: false, value: false };
    const owner = this.hotelOwners.get(booking.hotelId);
    if (this.caller !== owner) return { ok: false, value: false };
    this.releaseFunds(bookingId, booking.amount);
    booking.status = "checked-in";
    this.state.bookings.set(bookingId, booking);
    this.state.bookingUpdates.set(bookingId, {
      updatedStatus: "checked-in",
      updateTimestamp: this.blockHeight,
      updater: this.caller,
    });
    return { ok: true, value: true };
  }

  cancelBooking(bookingId: number): Result<boolean> {
    const booking = this.state.bookings.get(bookingId);
    if (!booking) return { ok: false, value: false };
    if (booking.guest !== this.caller) return { ok: false, value: false };
    if (booking.status !== "confirmed") return { ok: false, value: false };
    if (this.blockHeight >= booking.checkIn) return { ok: false, value: false };
    const fee = (booking.amount * this.state.cancellationFeeRate) / 100;
    const refund = booking.amount - fee;
    this.refundFunds(bookingId, refund);
    const owner = this.hotelOwners.get(booking.hotelId) ?? "";
    this.releaseFee(bookingId, fee, owner);
    booking.status = "cancelled";
    this.state.bookings.set(bookingId, booking);
    this.state.bookingUpdates.set(bookingId, {
      updatedStatus: "cancelled",
      updateTimestamp: this.blockHeight,
      updater: this.caller,
    });
    return { ok: true, value: true };
  }

  updateBookingStatus(bookingId: number, newStatus: string): Result<boolean> {
    const booking = this.state.bookings.get(bookingId);
    if (!booking) return { ok: false, value: false };
    const owner = this.hotelOwners.get(booking.hotelId) ?? "";
    if (this.caller !== booking.guest && this.caller !== owner) return { ok: false, value: false };
    if (!["pending", "confirmed", "checked-in", "cancelled"].includes(newStatus)) return { ok: false, value: false };
    if (booking.status === newStatus) return { ok: false, value: false };
    booking.status = newStatus;
    this.state.bookings.set(bookingId, booking);
    this.state.bookingUpdates.set(bookingId, {
      updatedStatus: newStatus,
      updateTimestamp: this.blockHeight,
      updater: this.caller,
    });
    return { ok: true, value: true };
  }

  getBookingCount(): Result<number> {
    return { ok: true, value: this.state.bookingCounter };
  }

  getBooking(bookingId: number): Booking | null {
    return this.state.bookings.get(bookingId) ?? null;
  }
}

describe("BookingCore", () => {
  let contract: BookingCoreMock;

  beforeEach(() => {
    contract = new BookingCoreMock();
    contract.reset();
  });

  it("books a room successfully", () => {
    contract.setAuthorityContract("ST2AUTH");
    contract.setHotelOwner(1, "ST3OWNER");
    contract.setAvailability(1, 101, 150, 160, true);
    const result = contract.bookRoom(1, 101, 150, 160, 500);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);
    const booking = contract.getBooking(0);
    expect(booking?.hotelId).toBe(1);
    expect(booking?.roomId).toBe(101);
    expect(booking?.guest).toBe("ST1GUEST");
    expect(booking?.checkIn).toBe(150);
    expect(booking?.checkOut).toBe(160);
    expect(booking?.amount).toBe(500);
    expect(booking?.status).toBe("confirmed");
    expect(contract.escrowLocks.get(0)).toBe(500);
  });

  it("rejects invalid hotel id", () => {
    contract.setAuthorityContract("ST2AUTH");
    const result = contract.bookRoom(0, 101, 150, 160, 500);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_HOTEL_ID);
  });

  it("rejects unavailable room", () => {
    contract.setAuthorityContract("ST2AUTH");
    contract.setHotelOwner(1, "ST3OWNER");
    contract.setAvailability(1, 101, 150, 160, false);
    const result = contract.bookRoom(1, 101, 150, 160, 500);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_ROOM_NOT_AVAILABLE);
  });

  it("confirms checkin successfully", () => {
    contract.setAuthorityContract("ST2AUTH");
    contract.setHotelOwner(1, "ST3OWNER");
    contract.setAvailability(1, 101, 150, 160, true);
    contract.bookRoom(1, 101, 150, 160, 500);
    contract.blockHeight = 150;
    contract.caller = "ST3OWNER";
    const result = contract.confirmCheckin(0);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const booking = contract.getBooking(0);
    expect(booking?.status).toBe("checked-in");
    expect(contract.escrowReleases).toEqual([{ id: 0, amount: 500 }]);
  });

  it("rejects confirm checkin by non-owner", () => {
    contract.setAuthorityContract("ST2AUTH");
    contract.setHotelOwner(1, "ST3OWNER");
    contract.setAvailability(1, 101, 150, 160, true);
    contract.bookRoom(1, 101, 150, 160, 500);
    contract.blockHeight = 150;
    contract.caller = "ST4FAKE";
    const result = contract.confirmCheckin(0);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("cancels booking successfully", () => {
    contract.setAuthorityContract("ST2AUTH");
    contract.setHotelOwner(1, "ST3OWNER");
    contract.setAvailability(1, 101, 150, 160, true);
    contract.bookRoom(1, 101, 150, 160, 500);
    contract.blockHeight = 140;
    contract.caller = "ST1GUEST";
    const result = contract.cancelBooking(0);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const booking = contract.getBooking(0);
    expect(booking?.status).toBe("cancelled");
    expect(contract.refunds).toEqual([{ id: 0, amount: 450 }]);
    expect(contract.fees).toEqual([{ id: 0, amount: 50, to: "ST3OWNER" }]);
  });

  it("rejects cancellation after check-in", () => {
    contract.setAuthorityContract("ST2AUTH");
    contract.setHotelOwner(1, "ST3OWNER");
    contract.setAvailability(1, 101, 150, 160, true);
    contract.bookRoom(1, 101, 150, 160, 500);
    contract.blockHeight = 150;
    const result = contract.cancelBooking(0);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("updates status successfully", () => {
    contract.setAuthorityContract("ST2AUTH");
    contract.setHotelOwner(1, "ST3OWNER");
    contract.setAvailability(1, 101, 150, 160, true);
    contract.bookRoom(1, 101, 150, 160, 500);
    contract.caller = "ST1GUEST";
    const result = contract.updateBookingStatus(0, "pending");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const booking = contract.getBooking(0);
    expect(booking?.status).toBe("pending");
  });

  it("rejects invalid status update", () => {
    contract.setAuthorityContract("ST2AUTH");
    contract.setHotelOwner(1, "ST3OWNER");
    contract.setAvailability(1, 101, 150, 160, true);
    contract.bookRoom(1, 101, 150, 160, 500);
    const result = contract.updateBookingStatus(0, "invalid");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("sets cancellation fee rate successfully", () => {
    contract.setAuthorityContract("ST2AUTH");
    const result = contract.setCancellationFeeRate(20);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.cancellationFeeRate).toBe(20);
  });

  it("rejects high cancellation fee rate", () => {
    contract.setAuthorityContract("ST2AUTH");
    const result = contract.setCancellationFeeRate(60);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("returns correct booking count", () => {
    contract.setAuthorityContract("ST2AUTH");
    contract.setHotelOwner(1, "ST3OWNER");
    contract.setAvailability(1, 101, 150, 160, true);
    contract.bookRoom(1, 101, 150, 160, 500);
    contract.setAvailability(1, 102, 170, 180, true);
    contract.bookRoom(1, 102, 170, 180, 600);
    const result = contract.getBookingCount();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(2);
  });

  it("parses booking params with Clarity types", () => {
    const hotelId = uintCV(1);
    const roomId = uintCV(101);
    const amount = uintCV(500);
    expect(hotelId.value).toEqual(BigInt(1));
    expect(roomId.value).toEqual(BigInt(101));
    expect(amount.value).toEqual(BigInt(500));
  });
});