import User from "../models/user.model.js"
import userValidation from "../validations/user.validation.js"
import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'

const register = async (req, res) => {
  try {
    const { body } = req;

    if (!body) {
      return res.status(400).json({ message: "Pas de données dans la requête" });
    }

    const { error } = userValidation(body).userCreate;
    if (error) {
      return res.status(400).json({ message: error.details[0].message });
    }

    const searchUser = await User.findOne({ email: body.email });
    if (searchUser) {
      return res.status(409).json({ message: "L'utilisateur existe déjà" });
    }

    const { prenom, nom, email, password } = body;

    const user = new User({
      prenom,
      nom,
      email,
      password,
      role: 'CLIENT'
    });

    const newUser = await user.save();

    const token = jwt.sign(
      {
        id: newUser._id,
        email: newUser.email,
        role: newUser.role
      },
      process.env.SECRET_KEY,
      { expiresIn: "24h" }
    );

    const { password: _, ...userResponse } = newUser.toObject();

    return res.status(201).json({
      user: userResponse,
      token
    });
  } catch (error) {
    console.log(error);
    res.status(500).json({
      message: "Erreur serveur",
      error: error.message
    });
  }
};

const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    const { error } = userValidation(req.body).userLogin;
    if (error) {
      return res.status(400).json({ message: error.details[0].message });
    }

    const user = await User.findOne({ email: email });
    if (!user) {
      return res.status(400).json({ message: "Identifiants invalides" });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(400).json({ message: "Identifiants invalides" });
    }

    if (user.suspended) {
      return res.status(403).json({ message: "Ce compte a été suspendu" });
    }

    const { password: _, ...userResponse } = user.toObject();

    const token = jwt.sign(
      {
        id: user._id,
        email: user.email,
        role: user.role
      },
      process.env.SECRET_KEY,
      { expiresIn: "24h" }
    );

    res.status(200).json({
      message: `${user.email} est connecté`,
      user: userResponse,
      token
    });
  } catch (error) {
    console.log(error);
    res.status(500).json({
      message: "Erreur serveur",
      error: error.message
    });
  }
};

const getAllUsers = async (req, res) => {
  try {
    const users = await User.find({}, { password: 0 });
    console.log('Users found:', users.length);
    return res.status(200).json(users);
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Erreur serveur", error: error.message });
  }
};

const getUserById = async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select('-password');
    if (!user) {
      return res.status(404).json({ message: "L'utilisateur n'existe pas" });
    }
    return res.status(200).json(user);
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Erreur serveur", error: error.message });
  }
};

const updateUser = async (req, res) => {
  try {
    const { body } = req;

    if (!body) {
      return res.status(400).json({ message: "Pas de données dans la requête" });
    }

    const { error } = userValidation(body).userUpdate;
    if (error) {
      return res.status(400).json({ message: error.details[0].message });
    }

    if (body.role && req.user.role !== "ADMIN" && req.user.role !== "MODERATEUR") {
      return res
        .status(403)
        .json({ message: "Vous ne pouvez pas modifier votre rôle." });
    }

    const updatedUser = await User.findByIdAndUpdate(req.params.id, body, {
      new: true,
    }).select("-password");

    if (!updatedUser) {
      return res.status(404).json({ message: "L'utilisateur n'existe pas" });
    }

    return res.status(200).json(updatedUser);
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Erreur serveur", error: error.message });
  }
};

const deleteUser = async (req, res) => {
  try {
    const user = await User.findByIdAndDelete(req.params.id);
    if (!user) {
      return res.status(404).json({ message: "L'utilisateur n'existe pas" });
    }
    return res.status(200).json({ message: "L'utilisateur a été supprimé" });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Erreur serveur", error: error.message });
  }
};

const suspendUser = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ message: "L'utilisateur n'existe pas" });
    }

    if (String(user._id) === String(req.user.id)) {
      return res.status(400).json({ message: "Vous ne pouvez pas suspendre votre propre compte" });
    }

    user.suspended = !user.suspended;
    const updatedUser = await user.save();

    const { password: _, ...userResponse } = updatedUser.toObject();
    return res.status(200).json({
      message: user.suspended ? "Utilisateur suspendu" : "Utilisateur réactivé",
      user: userResponse,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({ message: "Erreur serveur", error: error.message });
  }
};

export { register, login, getAllUsers, getUserById, updateUser, deleteUser, suspendUser };







