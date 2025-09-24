# 🏨 Blockchain-Based Hotel Booking System

A decentralized hotel booking platform built on the Stacks blockchain using Clarity smart contracts. This project ensures no double-booking, transparent pricing, and secure, trustless transactions between guests and hoteliers.

## ✨ Features

- 🛏️ **Immutable Booking Records**: Prevents double-booking with blockchain-verified room availability.
- 💸 **Secure Payments**: Handles payments via STX tokens with escrow functionality.
- 📅 **Transparent Availability**: Real-time room availability tracking.
- 🔒 **Guest Privacy**: Stores minimal guest data on-chain for privacy.
- ✅ **Dispute Resolution**: Automated refund mechanisms for cancellations or disputes.
- 🏢 **Hotel Management**: Allows hotels to manage rooms and pricing dynamically.

## 🛠 How It Works

### For Guests
1. Browse available rooms using `get-room-availability`.
2. Book a room by calling `book-room` with room ID, dates, and STX payment.
3. Funds are held in escrow until check-in is confirmed via `confirm-checkin`.
4. Cancel bookings with `cancel-booking` for eligible refunds.

### For Hoteliers
1. Register a hotel using `register-hotel` with details like name and location.
2. Add rooms with `add-room`, specifying room type and price.
3. Update pricing or availability using `update-room-details`.
4. Confirm guest check-ins to release escrow funds with `confirm-checkin`.

### For Verifiers
- Use `get-booking-details` to verify booking status and room allocation.
- Check hotel legitimacy with `get-hotel-details`.

